create or replace function public.confirm_razorpay_payment(
  p_order_id uuid,
  p_user_id uuid,
  p_razorpay_order_id text,
  p_razorpay_payment_id text,
  p_amount numeric,
  p_currency text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_payment_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Not authorized';
  end if;

  if p_razorpay_order_id is null or p_razorpay_payment_id is null
     or p_amount is null or p_amount <= 0 or p_currency <> 'INR' then
    raise exception 'Invalid captured payment details';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id and user_id = p_user_id
  for update;

  if not found then raise exception 'Order not found'; end if;
  if v_order.razorpay_order_id is distinct from p_razorpay_order_id then
    raise exception 'Razorpay order does not match';
  end if;
  if v_order.amount is distinct from p_amount or v_order.currency is distinct from p_currency then
    raise exception 'Payment amount or currency does not match';
  end if;
  if v_order.status not in ('pending','paid') then
    raise exception 'Order is not payable';
  end if;
  if v_order.status = 'paid' and v_order.razorpay_payment_id is distinct from p_razorpay_payment_id then
    raise exception 'Order was paid with a different payment';
  end if;

  insert into public.payments (
    order_id, user_id, provider, razorpay_order_id,
    razorpay_payment_id, amount, currency, status, updated_at
  ) values (
    v_order.id, v_order.user_id, 'razorpay', p_razorpay_order_id,
    p_razorpay_payment_id, p_amount, p_currency, 'captured', now()
  )
  on conflict (razorpay_order_id) do update
    set razorpay_payment_id = excluded.razorpay_payment_id,
        status = 'captured',
        updated_at = now()
    where public.payments.order_id = excluded.order_id
      and public.payments.user_id = excluded.user_id
      and public.payments.amount = excluded.amount
      and public.payments.currency = excluded.currency
      and (public.payments.razorpay_payment_id is null
           or public.payments.razorpay_payment_id = excluded.razorpay_payment_id)
  returning id into v_payment_id;

  if v_payment_id is null then
    raise exception 'Payment record conflicts with an existing transaction';
  end if;

  update public.orders
  set status = 'paid',
      razorpay_payment_id = p_razorpay_payment_id,
      payment_verified_at = coalesce(payment_verified_at, now())
  where id = v_order.id
    and user_id = p_user_id
    and razorpay_order_id = p_razorpay_order_id
    and (status = 'pending' or (status = 'paid' and razorpay_payment_id = p_razorpay_payment_id));

  if not found then raise exception 'Could not finalize order'; end if;

  return jsonb_build_object('verified', true, 'status', 'paid', 'order_id', v_order.id, 'payment_id', v_payment_id);
end;
$$;

revoke all on function public.confirm_razorpay_payment(uuid, uuid, text, text, numeric, text) from public, anon, authenticated;
grant execute on function public.confirm_razorpay_payment(uuid, uuid, text, text, numeric, text) to service_role;
