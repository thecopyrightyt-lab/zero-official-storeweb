import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const ALLOWED_ORIGINS=new Set(["https://zero-official-storeweb.vercel.app","https://nagatopup.vercel.app"]);
function headers(req:Request){const origin=req.headers.get("origin")||"";return {"Access-Control-Allow-Origin":ALLOWED_ORIGINS.has(origin)?origin:"null","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin","Content-Type":"application/json"};}
function reply(req:Request,body:Record<string,unknown>,status=200){return new Response(JSON.stringify(body),{status,headers:headers(req)});}
function safeEqual(a:string,b:string){if(a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;}
async function hmac(secret:string,message:string){const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);const sig=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(message));return [...new Uint8Array(sig)].map(x=>x.toString(16).padStart(2,"0")).join("");}
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("origin")||"";
 if(req.method==="OPTIONS")return ALLOWED_ORIGINS.has(origin)?new Response("ok",{headers:headers(req)}):new Response("Forbidden",{status:403});
 if(req.method!=="POST")return reply(req,{error:"Method not allowed"},405);
 if(!ALLOWED_ORIGINS.has(origin))return reply(req,{error:"Origin not allowed"},403);
 try{
  const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),keyId=Deno.env.get("RAZORPAY_KEY_ID"),secret=Deno.env.get("RAZORPAY_KEY_SECRET");
  if(!url||!anon||!service||!keyId||!secret)return reply(req,{error:"Payment verification is not configured"},503);
  const auth=req.headers.get("Authorization");if(!auth)return reply(req,{error:"Authentication required"},401);
  const authClient=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:{user},error:authError}=await authClient.auth.getUser();if(authError||!user)return reply(req,{error:"Invalid user session"},401);
  const raw=await req.text();if(raw.length>4096)return reply(req,{error:"Request too large"},413);
  let b:Record<string,unknown>;try{const p=JSON.parse(raw);if(!p||typeof p!=="object"||Array.isArray(p))throw 0;b=p;}catch{return reply(req,{error:"Invalid JSON request"},400);}
  const internalId=b.order_id,paymentId=b.razorpay_payment_id,rpOrderId=b.razorpay_order_id,signature=b.razorpay_signature;
  if(typeof internalId!=="string"||typeof paymentId!=="string"||!/^pay_[A-Za-z0-9]+$/.test(paymentId)||typeof rpOrderId!=="string"||!/^order_[A-Za-z0-9]+$/.test(rpOrderId)||typeof signature!=="string"||!/^[a-f0-9]{64}$/i.test(signature))return reply(req,{error:"Invalid payment response"},400);
  const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:order,error:orderError}=await admin.from("orders").select("id,user_id,amount,currency,status,razorpay_order_id,razorpay_payment_id").eq("id",internalId).eq("user_id",user.id).maybeSingle();
  if(orderError||!order)return reply(req,{error:"Order not found"},404);
  if(order.status!=="pending"||order.razorpay_order_id!==rpOrderId)return reply(req,{error:"Payment does not match this pending order"},409);
  const expected=await hmac(secret,rpOrderId+"|"+paymentId);if(!safeEqual(expected,signature.toLowerCase()))return reply(req,{error:"Payment signature could not be verified"},400);
  const api=await fetch("https://api.razorpay.com/v1/payments/"+encodeURIComponent(paymentId),{headers:{"Authorization":"Basic "+btoa(keyId+":"+secret)}});
  const payment=await api.json();
  if(!api.ok||payment.order_id!==rpOrderId||payment.currency!=="INR"||payment.amount!==Math.round(Number(order.amount)*100)||payment.status!=="captured")return reply(req,{error:"Payment is authentic but not yet captured for the correct amount. Please contact support if money was deducted."},409);
  const {data:finalized,error:finalizeError}=await admin.rpc("confirm_razorpay_payment",{p_order_id:order.id,p_user_id:user.id,p_razorpay_order_id:rpOrderId,p_razorpay_payment_id:paymentId,p_amount:Number(order.amount),p_currency:"INR"});
  if(finalizeError||!finalized?.verified)return reply(req,{error:"Payment was verified but could not be safely recorded. Contact support with your payment ID."},500);
  return reply(req,{verified:true,status:"paid",order_id:order.id});
 }catch(e){console.error("Payment verification error",e);return reply(req,{error:"Could not verify payment. Please contact support if money was deducted."},500);}
});