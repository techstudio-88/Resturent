/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck -- Supabase Edge Function runs in the Deno runtime, not the Next.js TypeScript runtime.
import webpush from "npm:web-push@3.6.7";
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json"}});
const supabaseUrl=Deno.env.get("SUPABASE_URL")!,serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
async function rest(path:string,init:RequestInit={}){const response=await fetch(`${supabaseUrl}/rest/v1/${path}`,{...init,headers:{apikey:serviceKey,Authorization:`Bearer ${serviceKey}`,"Content-Type":"application/json",...(init.headers||{})}});if(!response.ok)throw new Error(`Supabase REST ${response.status}: ${await response.text()}`);return response.status===204?null:response.json();}
function targetRoles(type:string):string[]{
 if(type==="new_order")return ["owner","manager","waiter","kitchen","cashier"];
 if(type==="assist"||type==="service_request"||type==="service_request_update")return ["owner","manager","waiter"];
 if(type.includes("payment"))return ["owner","manager","cashier"];
 if(type.includes("stock"))return ["owner","manager"];
 if(type==="cash_variance")return ["owner","manager"];
 if(type==="payment_attention")return ["owner","manager","cashier"];
 if(type==="order_ready")return ["owner","manager","waiter","kitchen"];
 if(type==="order_preparing"||type==="order_accepted")return ["owner","manager","kitchen","waiter"];
 if(type==="order_served")return ["owner","manager","waiter"];
 if(type==="order_completed")return ["owner","manager","cashier"];
 if(type==="order_cancelled"||type==="order_rejected")return ["owner","manager","waiter","kitchen","cashier"];
 if(type.includes("delay"))return ["owner","manager","waiter","kitchen"];
 return ["owner","manager"];
}
function targetUrl(record:Record<string,unknown>):string{const type=String(record.type||""),id=typeof record.order_id==="string"?record.order_id:"";if(id&&(type==="new_order"||type.startsWith("order_")))return `/orders?orderId=${encodeURIComponent(id)}`;if(type==="assist"||type==="service_request"||type==="service_request_update")return "/service-requests";if(type.includes("payment")||type==="cash_variance")return "/cashier";if(type.includes("stock"))return "/inventory";return "/workspace";}
async function send(table:"push_subscriptions"|"guest_push_subscriptions",subscriptions:Array<{id:string;endpoint:string;p256dh:string;auth:string}>,notification:Record<string,unknown>){let delivered=0;const expired:string[]=[];await Promise.all(subscriptions.map(async s=>{try{await webpush.sendNotification({endpoint:s.endpoint,keys:{p256dh:s.p256dh,auth:s.auth}},JSON.stringify(notification),{TTL:120,urgency:"high"});delivered++;}catch(e){const status=(e as {statusCode?:number}).statusCode;if(status===404||status===410)expired.push(s.id);else console.error("Push delivery failed",status||"unknown");}}));if(expired.length){const ids=expired.map(id=>`"${id}"`).join(",");await rest(`${table}?id=in.(${encodeURIComponent(ids)})`,{method:"DELETE"});}return {delivered,expired:expired.length};}
Deno.serve(async request=>{
 if(request.method!=="POST")return json({error:"Method not allowed"},405);
 if(!supabaseUrl||!serviceKey)return json({error:"Push service is not configured"},503);
 try{
  const secrets=await rest("rpc/tapmenu_get_push_secrets",{method:"POST",body:"{}"}) as Record<string,string>;
  const provided=request.headers.get("x-tapmenu-hook-secret")||"";
  if(!provided||provided!==secrets.tapmenu_push_hook_secret)return json({error:"Unauthorized webhook"},401);
  if(!secrets.tapmenu_vapid_private_key||!secrets.tapmenu_vapid_public_key||!secrets.tapmenu_vapid_subject)return json({error:"VAPID configuration is incomplete"},503);
  const payload=await request.json() as {record?:Record<string,unknown>},record=payload.record||{};
  const restaurantId=String(record.restaurant_id||"");if(!/^[0-9a-f-]{36}$/i.test(restaurantId))return json({error:"Invalid restaurant"},400);
  webpush.setVapidDetails(secrets.tapmenu_vapid_subject,secrets.tapmenu_vapid_public_key,secrets.tapmenu_vapid_private_key);
  const type=String(record.type||"update"),orderId=typeof record.order_id==="string"?record.order_id:"";
  if(type.startsWith("guest_")){
   if(!orderId)return json({delivered:0,reason:"Guest event has no order"});
   const [subs,orders]=await Promise.all([
    rest(`guest_push_subscriptions?restaurant_id=eq.${restaurantId}&order_id=eq.${encodeURIComponent(orderId)}&select=id,endpoint,p256dh,auth`) as Promise<Array<{id:string;endpoint:string;p256dh:string;auth:string}>>,
    rest(`orders?id=eq.${encodeURIComponent(orderId)}&select=public_token,order_no`) as Promise<Array<{public_token:string;order_no:number}>>
   ]);
   if(!subs.length||!orders.length)return json({delivered:0,reason:"No customer device subscribed"});
   return json(await send("guest_push_subscriptions",subs,{title:String(record.title||"Your order update").slice(0,90),body:String(record.body||"Open TapMenu to follow your order.").slice(0,180),icon:"/icons/icon-192.png",badge:"/icons/icon-192.png",tag:`tapmenu-guest-${orderId}-${type}`,renotify:true,data:{url:`/track/${encodeURIComponent(orders[0].public_token)}`,orderId}}));
  }
  const members=await rest(`restaurant_members?restaurant_id=eq.${restaurantId}&is_active=eq.true&select=user_id,role`) as Array<{user_id:string;role:string}>;
  const roles=targetRoles(type),targetId=typeof record.target_id==="string"?record.target_id:null;
  const ids=members.filter(m=>targetId?m.user_id===targetId:roles.includes(m.role)).map(m=>m.user_id);
  if(!ids.length)return json({delivered:0,reason:"No subscribed recipients"});
  const inFilter=ids.map(id=>`"${id}"`).join(",");
  const subs=await rest(`push_subscriptions?restaurant_id=eq.${restaurantId}&user_id=in.(${encodeURIComponent(inFilter)})&select=id,endpoint,p256dh,auth`) as Array<{id:string;endpoint:string;p256dh:string;auth:string}>;
  if(!subs.length)return json({delivered:0,reason:"No device subscriptions"});
  const result=await send("push_subscriptions",subs,{title:String(record.title||"TapMenu update").slice(0,90),body:String(record.body||"Open TapMenu to view the latest update.").slice(0,180),icon:"/icons/icon-192.png",badge:"/icons/icon-192.png",tag:`tapmenu-${type}-${String(record.id||crypto.randomUUID())}`,renotify:true,data:{url:targetUrl(record),notificationId:record.id||null,orderId:record.order_id||null}});
  if(result.delivered>0&&record.id)await rest(`notifications?id=eq.${encodeURIComponent(String(record.id))}`,{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({delivered_at:new Date().toISOString()})});
  return json(result);
 }catch(error){console.error("TapMenu push handler failed",error);return json({error:"Push delivery failed"},500);}
});
