import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ALLOWED_ORIGINS = new Set(["https://zero-official-storeweb.vercel.app", "https://nagatopup.vercel.app"]);
function cors(req: Request) {
  const origin = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.has(origin) ? origin : "null",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
    "Content-Type": "application/json",
  };
}
function reply(req: Request, body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: cors(req) });
}
function isUuid(v: unknown): v is string {
  return typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
}
Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") || "";
  if (req.method === "OPTIONS") return ALLOWED_ORIGINS.has(origin) ? new Response("ok", {headers:cors(req)}) : new Response("Forbidden",{status:403});
  if (req.method !== "POST") return reply(req,{error:"Method not allowed"},405);
  if (!ALLOWED_ORIGINS.has(origin)) return reply(req,{error:"Origin not allowed"},403);
  try {
    const supabaseUrl=Deno.env.get("SUPABASE_URL"), anonKey=Deno.env.get("SUPABASE_ANON_KEY"), serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const keyId=Deno.env.get("RAZORPAY_KEY_ID"), keySecret=Deno.env.get("RAZORPAY_KEY_SECRET");
    if(!supabaseUrl||!anonKey||!serviceKey||!keyId||!keySecret) return reply(req,{error:"Payment service is not configured. Please contact support."},503);
    const authHeader=req.headers.get("Authorization"); if(!authHeader) return reply(req,{error:"Authentication required"},401);
    const authClient=createClient(supabaseUrl,anonKey,{global:{headers:{Authorization:authHeader}},auth:{persistSession:false,autoRefreshToken:false}});
    const {data:{user},error:authError}=await authClient.auth.getUser();
    if(authError||!user) return reply(req,{error:"Invalid user session"},401);
    const raw=await req.text(); if(raw.length>8192) return reply(req,{error:"Request too large"},413);
    let body:Record<string,unknown>; try { const parsed=JSON.parse(raw); if(!parsed||typeof parsed!=="object"||Array.isArray(parsed)) throw 0; body=parsed; } catch { return reply(req,{error:"Invalid JSON request"},400); }
    const sku=body.sku, idem=body.idempotency_key, details=body.player_details;
    if(typeof sku!=="string"||!/^[a-z0-9][a-z0-9_-]{1,79}$/.test(sku)||!isUuid(idem)||!details||typeof details!=="object"||Array.isArray(details)) return reply(req,{error:"Invalid order details"},400);
    if(Object.keys(details as object).length>8) return reply(req,{error:"Too many player detail fields"},400);
    const admin=createClient(supabaseUrl,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data:product,error:productError}=await admin.from("product_catalog").select("sku,game,package_name,price_inr,required_fields").eq("sku",sku).eq("active",true).maybeSingle();
    if(productError) return reply(req,{error:"Unable to validate this package"},500);
    if(!product) return reply(req,{error:"This package is unavailable"},404);
    const clean:Record<string,string>={};
    for(const field of (product.required_fields as string[])) {
      const value=(details as Record<string,unknown>)[field];
      if(typeof value!=="string"||!value.trim()||value.trim().length>128) return reply(req,{error:"Please provide valid "+field.replaceAll("_"," ")},400);
      clean[field]=value.trim();
    }
    const amount=Number(product.price_inr), paise=Math.round(amount*100);
    if(!Number.isFinite(amount)||amount<=0||!Number.isSafeInteger(paise)) return reply(req,{error:"This package cannot be purchased right now"},500);
    let {data:order,error:lookupError}=await admin.from("orders").select("id,user_id,amount,currency,status,razorpay_order_id,game,package_name,created_at").eq("user_id",user.id).eq("idempotency_key",idem).maybeSingle();
    if(lookupError) return reply(req,{error:"Unable to retrieve your order"},500);
    if(order && (order.status!=="pending" || Number(order.amount)!==amount || order.currency!=="INR")) return reply(req,{error:"This order cannot be paid. Please start a new order."},409);
    if(!order) {
      const {data:created,error:insertError}=await admin.from("orders").insert({user_id:user.id,game:product.game,package_name:product.package_name,amount,currency:"INR",status:"pending",sku:product.sku,player_details:clean,product_snapshot:{sku:product.sku,game:product.game,package_name:product.package_name,price_inr:amount},idempotency_key:idem}).select("id,user_id,amount,currency,status,razorpay_order_id,game,package_name,created_at").single();
      if(insertError) {
        if(insertError.code==="23505") return reply(req,{error:"This order request was already submitted. Please retry once."},409);
        console.error("Order insert failed",insertError.code); return reply(req,{error:"Unable to create your order"},500);
      }
      order=created;
    }
    if(order.razorpay_order_id) { const {error:paymentRecordError}=await admin.from("payments").upsert({order_id:order.id,user_id:user.id,provider:"razorpay",razorpay_order_id:order.razorpay_order_id,amount:Number(order.amount),currency:"INR",status:"created",updated_at:new Date().toISOString()},{onConflict:"order_id"}); if(paymentRecordError){console.error("Could not save payment record",paymentRecordError.code);return reply(req,{error:"Payment setup record could not be saved. Please retry before paying."},500);} return reply(req,{order:{id:order.id,game:order.game,package_name:order.package_name,amount:order.amount,currency:order.currency,status:order.status},razorpay:{key_id:keyId,order_id:order.razorpay_order_id,amount:paise,currency:"INR"},reused:true}); }
    const rpResponse=await fetch("https://api.razorpay.com/v1/orders",{method:"POST",headers:{"Authorization":"Basic "+btoa(keyId+":"+keySecret),"Content-Type":"application/json"},body:JSON.stringify({amount:paise,currency:"INR",receipt:String(order.id),notes:{naga_order_id:String(order.id),sku:String(product.sku)}})});
    const rp=await rpResponse.json();
    if(!rpResponse.ok||typeof rp.id!=="string") { console.error("Razorpay order API rejected request",rpResponse.status,rp.error?.code||"unknown"); return reply(req,{error:"Razorpay could not start this payment. Please try again."},502); }
    const {error:updateError}=await admin.from("orders").update({razorpay_order_id:rp.id}).eq("id",order.id).eq("user_id",user.id).eq("status","pending");
    if(updateError) { console.error("Could not save Razorpay order id",updateError.code); return reply(req,{error:"Payment setup could not be saved. Please contact support before retrying."},500); }
    const {error:paymentRecordError}=await admin.from("payments").upsert({order_id:order.id,user_id:user.id,provider:"razorpay",razorpay_order_id:rp.id,amount:Number(order.amount),currency:"INR",status:"created",updated_at:new Date().toISOString()},{onConflict:"order_id"});
    if(paymentRecordError) { console.error("Could not save payment record",paymentRecordError.code); return reply(req,{error:"Payment setup record could not be saved. Please retry before paying."},500); }
    return reply(req,{order:{id:order.id,game:order.game,package_name:order.package_name,amount:order.amount,currency:order.currency,status:order.status},razorpay:{key_id:keyId,order_id:rp.id,amount:paise,currency:"INR"},reused:false},201);
  } catch(e) { console.error("Order creation error",e); return reply(req,{error:"Unable to start payment right now"},500); }
});