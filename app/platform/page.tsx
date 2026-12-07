"use client";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Activity, ArrowDownToLine, Building2, Check, CreditCard, LoaderCircle, LogOut, Plus, RefreshCw, ShieldCheck, Store, Users, X, MessageCircle, QrCode } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { PortalMobileNav } from "@/components/portal-navigation";

type Plan={id:string;code:string;name:string;description:string;price_paise:number;billing_interval:string;limits:Record<string,number>;features:string[];is_active:boolean;created_at:string};
type Restaurant={id:string;name:string;slug:string;status:string;created_at:string;primary_owner_user_id:string|null};
type Subscription={id:string;restaurant_id:string;status:string;starts_at:string;current_period_end:string|null;plan_id:string;subscription_plans?:{name:string;price_paise:number;billing_interval:string}|null};
type Audit={id:number;actor_user_id:string|null;action:string;target_type:string;target_id:string|null;created_at:string;metadata:Record<string,unknown>};
type BillingRequest={id:string;restaurant_id:string;subject:string;message:string;status:string;reply:string;created_at:string;restaurants?:{name:string;slug:string}|null};
type PaymentSubmission={id:string;restaurant_id:string;plan_id:string;amount_paise:number;utr_reference:string;proof_url:string;proof_view_url?:string;customer_note:string;status:string;admin_note:string;created_at:string;restaurants?:{name:string;slug:string}|null;subscription_plans?:{name:string;billing_interval:string}|null};
type BillingSettings={whatsapp_number:string;qr_image_url:string;payment_instructions:string;upi_id:string};
type PlatformAdmin={user_id:string;email:string|null;email_verified:boolean;account_enabled:boolean;created_at:string;created_by:string|null};
type SubscriptionEditorState={restaurantId:string;restaurantName:string;planId:string;status:string;periodEnd:string;note:string};
const dateInput=(value:string|null)=>value?new Date(value).toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"}):"";
const money=(paise:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format((paise||0)/100);
const date=(value:string|null)=>value?new Date(value).toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"}):"—";
const emptyForm={id:"",code:"",name:"",description:"",price:"0",interval:"monthly",maxTables:"10",maxBranches:"1",maxEmployees:"5",maxMenuItems:"50",features:"digital_menu, qr_nfc, kitchen_display, guest_order_tracking, counter_pos",active:true};

export default function PlatformPage(){
 const router=useRouter();
 const [admin,setAdmin]=useState(false);const [loading,setLoading]=useState(true);const [saving,setSaving]=useState(false);
 const [platformAdmins,setPlatformAdmins]=useState<PlatformAdmin[]>([]);const [adminAccessAvailable,setAdminAccessAvailable]=useState(false);const [adminAccessError,setAdminAccessError]=useState("");const [adminEmail,setAdminEmail]=useState("");const [adminBusy,setAdminBusy]=useState("");
 const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const [plans,setPlans]=useState<Plan[]>([]);const [restaurants,setRestaurants]=useState<Restaurant[]>([]);const [subscriptions,setSubscriptions]=useState<Subscription[]>([]);const [audit,setAudit]=useState<Audit[]>([]);const [requests,setRequests]=useState<BillingRequest[]>([]);const [replyDrafts,setReplyDrafts]=useState<Record<string,string>>({});const [requestBusy,setRequestBusy]=useState("");
 const [payments,setPayments]=useState<PaymentSubmission[]>([]);const [paymentNotes,setPaymentNotes]=useState<Record<string,string>>({});const [paymentBusy,setPaymentBusy]=useState("");const [paymentFilter,setPaymentFilter]=useState("pending");const [paymentQuery,setPaymentQuery]=useState("");
 const [billingSettings,setBillingSettings]=useState<BillingSettings>({whatsapp_number:"",qr_image_url:"",payment_instructions:"Pay using the plan-specific QR or UPI Intent. Phone notifications are unverified alerts; independently verify bank credits before approving.",upi_id:""});const [settingsSaving,setSettingsSaving]=useState(false);
 const [qrUpload,setQrUpload]=useState<File|null>(null);const [qrImageFailed,setQrImageFailed]=useState(false);const [qrUploadPreview,setQrUploadPreview]=useState("");
 useEffect(()=>()=>{if(qrUploadPreview.startsWith("blob:"))URL.revokeObjectURL(qrUploadPreview);},[qrUploadPreview]);
 const [query,setQuery]=useState("");const [tenantStatusFilter,setTenantStatusFilter]=useState("all");const [auditQuery,setAuditQuery]=useState("");
 const [subscriptionQuery,setSubscriptionQuery]=useState("");const [requestQuery,setRequestQuery]=useState("");const [requestFilter,setRequestFilter]=useState("open");const [planQuery,setPlanQuery]=useState("");const [planFilter,setPlanFilter]=useState("all");
 const [form,setForm]=useState(emptyForm);const [editor,setEditor]=useState(false);const [subscriptionEditor,setSubscriptionEditor]=useState<SubscriptionEditorState|null>(null);const [subscriptionBusy,setSubscriptionBusy]=useState(false);const [subscriptionStatusFilter,setSubscriptionStatusFilter]=useState("all");
 const load=useCallback(async()=>{
  const supabase=getSupabaseBrowserClient();if(!supabase){router.replace("/login");return;}
  setLoading(true);setError("");
  const {data:session}=await supabase.auth.getSession();if(!session.session){router.replace("/login");return;}
  const {data:ctx,error:ctxError}=await supabase.rpc("get_my_tapmenu_context");
  if(ctxError){setError(ctxError.message);setLoading(false);return;}
  const context=(ctx??{}) as {disabled?:boolean;is_platform_admin?:boolean};
  if(context.disabled||!context.is_platform_admin){router.replace("/");return;}
  setAdmin(true);
  const [planRes,restaurantRes,subscriptionRes,auditRes,requestRes,paymentRes,settingsRes]=await Promise.all([
   supabase.from("subscription_plans").select("*").order("created_at",{ascending:false}),
   supabase.from("restaurants").select("id,name,slug,status,created_at,primary_owner_user_id").order("created_at",{ascending:false}),
   supabase.from("subscriptions").select("id,restaurant_id,status,starts_at,current_period_end,plan_id,subscription_plans(name,price_paise,billing_interval)").order("created_at",{ascending:false}),
   supabase.from("platform_audit_logs").select("id,actor_user_id,action,target_type,target_id,created_at,metadata").order("created_at",{ascending:false}).limit(100),
   supabase.from("support_requests").select("id,restaurant_id,subject,message,status,reply,created_at,restaurants(name,slug)").order("created_at",{ascending:false}).limit(30),
   supabase.from("billing_payment_submissions").select("id,restaurant_id,plan_id,amount_paise,utr_reference,proof_url,customer_note,status,admin_note,created_at,restaurants(name,slug),subscription_plans(name,billing_interval)").order("created_at",{ascending:false}).limit(50),
   supabase.from("platform_billing_settings").select("whatsapp_number,qr_image_url,payment_instructions,upi_id").eq("id",true).maybeSingle()
  ]);
  const sectionErrors=[["Plans",planRes.error],["Restaurants",restaurantRes.error],["Subscriptions",subscriptionRes.error],["Audit log",auditRes.error],["Support requests",requestRes.error],["Payment queue",paymentRes.error],["Billing settings",settingsRes.error]].filter(([,err])=>Boolean(err)) as [string,{message:string}][];
  setPlans((planRes.data??[]) as unknown as Plan[]);setRestaurants((restaurantRes.data??[]) as Restaurant[]);
  setSubscriptions((subscriptionRes.data??[]) as unknown as Subscription[]);setAudit((auditRes.data??[]) as Audit[]);setRequests((requestRes.data??[]) as unknown as BillingRequest[]);
  const paymentRows=(paymentRes.data??[]) as unknown as PaymentSubmission[];
  const paymentRowsWithProof=await Promise.all(paymentRows.map(async payment=>{
   if(!payment.proof_url||/^https:\/\//i.test(payment.proof_url))return payment;
   const {data,error:proofError}=await supabase.storage.from("tapmenu-payment-proofs").createSignedUrl(payment.proof_url,600);
   return {...payment,proof_view_url:proofError?"":(data?.signedUrl??"")};
  }));
  setPayments(paymentRowsWithProof);if(settingsRes.data)setBillingSettings(settingsRes.data as BillingSettings);if(sectionErrors.length)setError("Some control-centre sections could not load: "+sectionErrors.map(([name,err])=>name+" ("+err.message+")").join(" · "));
  const {data:adminRows,error:adminRowsError}=await supabase.rpc("platform_list_admins");
  setAdminAccessAvailable(!adminRowsError);setAdminAccessError(adminRowsError?.message??"");
  if(!adminRowsError)setPlatformAdmins((Array.isArray(adminRows)?adminRows:[]) as PlatformAdmin[]);
  setLoading(false);
 },[router]);
 useEffect(()=>{void load();},[load]);
 const activeSubs=subscriptions.filter(s=>s.status==="active"&&Boolean(s.current_period_end)&&new Date(s.current_period_end as string)>new Date());
 const mrr=activeSubs.reduce((sum,s)=>sum+(s.subscription_plans?.billing_interval==="yearly"?s.subscription_plans.price_paise/12:s.subscription_plans?.price_paise??0),0);
 const filtered=useMemo(()=>restaurants.filter(r=>(tenantStatusFilter==="all"||r.status===tenantStatusFilter)&&(r.name+" "+r.slug+" "+r.status).toLowerCase().includes(query.trim().toLowerCase())),[restaurants,query,tenantStatusFilter]);
 const filteredAudit=useMemo(()=>audit.filter(a=>(a.action+" "+a.target_type+" "+(a.target_id??"")+" "+(a.actor_user_id??"")+" "+JSON.stringify(a.metadata??{})).toLowerCase().includes(auditQuery.trim().toLowerCase())),[audit,auditQuery]);
 const filteredPlans=useMemo(()=>plans.filter(p=>(planFilter==="all"||(planFilter==="active"?p.is_active:!p.is_active))&&(p.name+" "+p.code+" "+p.billing_interval).toLowerCase().includes(planQuery.trim().toLowerCase())),[plans,planFilter,planQuery]);
 const filteredSubscriptions=useMemo(()=>subscriptions.filter(s=>{const restaurant=restaurants.find(r=>r.id===s.restaurant_id);const expired=s.current_period_end!==null&&new Date(s.current_period_end)<=new Date()&&["active","trialing","past_due"].includes(s.status);const displayStatus=expired?"expired":s.status;return (subscriptionStatusFilter==="all"||displayStatus===subscriptionStatusFilter)&&((restaurant?.name??"")+" "+(restaurant?.slug??"")+" "+(s.subscription_plans?.name??"")+" "+displayStatus).toLowerCase().includes(subscriptionQuery.trim().toLowerCase());}),[subscriptions,restaurants,subscriptionQuery,subscriptionStatusFilter]);
 const filteredRequests=useMemo(()=>requests.filter(r=>(requestFilter==="all"||r.status===requestFilter)&&((r.restaurants?.name??r.restaurant_id)+" "+r.subject+" "+r.message+" "+r.status).toLowerCase().includes(requestQuery.trim().toLowerCase())),[requests,requestFilter,requestQuery]);
 const subscriptionCounts={active:subscriptions.filter(s=>s.status==="active"&&s.current_period_end!==null&&new Date(s.current_period_end)>new Date()).length,trial:subscriptions.filter(s=>s.status==="trialing").length,paused:subscriptions.filter(s=>s.status==="paused").length,cancelled:subscriptions.filter(s=>s.status==="cancelled").length,expired:subscriptions.filter(s=>s.status==="expired"||(["active","trialing","past_due"].includes(s.status)&&s.current_period_end!==null&&new Date(s.current_period_end)<=new Date())).length};
 function downloadCsv(filename:string,headers:string[],rows:(string|number|null|undefined)[][]){
  const cell=(value:unknown)=>{let v=String(value??"");if(/^[=+@-]/.test(v)||v.charCodeAt(0)===9||v.charCodeAt(0)===13)v="'"+v;return '"'+v.replace(/"/g,'""')+'"';};
  const csv=String.fromCharCode(65279)+[headers,...rows].map(row=>row.map(cell).join(",")).join(String.fromCharCode(13,10));
  const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8;"}));const a=document.createElement("a");a.href=url;a.download=filename;a.click();URL.revokeObjectURL(url);
 }
 function exportTenants(){downloadCsv("tapmenu-restaurants.csv",["Restaurant","Slug","Status","Created","Current subscription","Subscription status"],filtered.map(r=>{const s=subscriptions.find(x=>x.restaurant_id===r.id);return [r.name,r.slug,r.status,r.created_at,s?.subscription_plans?.name??"",s?.status??""];}));}
 function exportSubscriptions(){downloadCsv("tapmenu-subscriptions.csv",["Restaurant","Slug","Plan","Interval","Price INR","Status","Started","Period end"],filteredSubscriptions.map(s=>{const r=restaurants.find(x=>x.id===s.restaurant_id);return [r?.name??s.restaurant_id,r?.slug??"",s.subscription_plans?.name??"",s.subscription_plans?.billing_interval??"",((s.subscription_plans?.price_paise??0)/100).toFixed(2),s.status,s.starts_at,s.current_period_end??""];}));}
 function exportPlans(){downloadCsv("tapmenu-plan-catalogue.csv",["Plan","Code","Description","Billing interval","Price INR","Active","Limits","Features"],filteredPlans.map(p=>[p.name,p.code,p.description,p.billing_interval,(p.price_paise/100).toFixed(2),p.is_active?"yes":"no",JSON.stringify(p.limits),p.features.join(" | ")]));}
 function exportRequests(){downloadCsv("tapmenu-billing-requests.csv",["Restaurant","Slug","Subject","Message","Status","Reply","Created"],filteredRequests.map(r=>[r.restaurants?.name??r.restaurant_id,r.restaurants?.slug??"",r.subject,r.message,r.status,r.reply,r.created_at]));}
 function exportAudit(){downloadCsv("tapmenu-platform-audit.csv",["Action","Actor user id","Target type","Target id","Created at","Metadata"],filteredAudit.map(a=>[a.action,a.actor_user_id??"",a.target_type,a.target_id,a.created_at,JSON.stringify(a.metadata)]));}



 const filteredPayments=useMemo(()=>payments.filter(p=>(paymentFilter==="all"||p.status===paymentFilter)&&((p.restaurants?.name??p.restaurant_id)+" "+p.utr_reference+" "+(p.subscription_plans?.name??"")+" "+p.status).toLowerCase().includes(paymentQuery.trim().toLowerCase())),[payments,paymentFilter,paymentQuery]);
 const duplicateUtrs=useMemo(()=>{const counts=new Map<string,number>();payments.forEach(p=>{const key=p.utr_reference.trim().toLowerCase();if(key)counts.set(key,(counts.get(key)??0)+1);});return counts;},[payments]);
 const pendingPayments=useMemo(()=>payments.filter(p=>p.status==="pending"),[payments]);
 const pendingPaymentAmount=pendingPayments.reduce((sum,p)=>sum+(p.amount_paise||0),0);
 const nowMs=Date.now();const dayMs=86400000;
 const renewalsDue7Days=subscriptions.filter(s=>["active","trialing","past_due"].includes(s.status)&&s.current_period_end&&new Date(s.current_period_end).getTime()>nowMs&&new Date(s.current_period_end).getTime()<=nowMs+7*dayMs);
 const renewalsDue30Days=subscriptions.filter(s=>["active","trialing","past_due"].includes(s.status)&&s.current_period_end&&new Date(s.current_period_end).getTime()>nowMs&&new Date(s.current_period_end).getTime()<=nowMs+30*dayMs);
 const overdueSubscriptions=subscriptions.filter(s=>s.status==="past_due"||(["active","trialing"].includes(s.status)&&s.current_period_end&&new Date(s.current_period_end).getTime()<=nowMs));
 const trialsEndingSoon=subscriptions.filter(s=>s.status==="trialing"&&s.current_period_end&&new Date(s.current_period_end).getTime()>nowMs&&new Date(s.current_period_end).getTime()<=nowMs+7*dayMs);
 const verifiedRevenue30d=payments.filter(p=>p.status==="approved"&&new Date(p.created_at).getTime()>=nowMs-30*dayMs).reduce((sum,p)=>sum+(p.amount_paise||0),0);
 const resolvedPayments=payments.filter(p=>p.status==="approved"||p.status==="rejected");
 const paymentApprovalRate=resolvedPayments.length?Math.round(payments.filter(p=>p.status==="approved").length/resolvedPayments.length*100):null;
 const openSupportCount=requests.filter(r=>r.status==="open"||r.status==="in_progress").length;
 const oldestPendingHours=pendingPayments.length?Math.max(0,Math.floor((Date.now()-Math.min(...pendingPayments.map(p=>new Date(p.created_at).getTime())))/3600000)):0;
 const duplicatePendingUtrs=useMemo(()=>{const counts=new Map<string,number>();pendingPayments.forEach(p=>{const key=p.utr_reference.trim().toLowerCase();if(key)counts.set(key,(counts.get(key)??0)+1);});return new Set([...counts].filter(([,count])=>count>1).map(([key])=>key));},[pendingPayments]);

 function editPlan(plan?:Plan){if(!plan){setForm(emptyForm);}else{setForm({id:plan.id,code:plan.code,name:plan.name,description:plan.description,price:String(plan.price_paise/100),interval:plan.billing_interval,maxTables:String(plan.limits.maxTables??0),maxBranches:String(plan.limits.maxBranches??0),maxEmployees:String(plan.limits.maxEmployees??0),maxMenuItems:String(plan.limits.maxMenuItems??0),features:plan.features.join(", "),active:plan.is_active});}setEditor(true);}
 async function savePlan(e:FormEvent){e.preventDefault();const supabase=getSupabaseBrowserClient();if(!supabase||!admin)return;setSaving(true);setError("");setNotice("");
  const limits={maxTables:Math.max(0,Number(form.maxTables)||0),maxBranches:Math.max(0,Number(form.maxBranches)||0),maxEmployees:Math.max(0,Number(form.maxEmployees)||0),maxMenuItems:Math.max(0,Number(form.maxMenuItems)||0)};
  const features=form.features.split(",").map(x=>x.trim()).filter(Boolean);
  const {error:saveError}=await supabase.rpc("platform_upsert_plan",{p_id:form.id,p_code:form.code.trim().toLowerCase(),p_name:form.name.trim(),p_description:form.description.trim(),p_price_paise:Math.round(Number(form.price||0)*100),p_interval:form.interval,p_limits:limits,p_features:features,p_is_active:form.active});
  setSaving(false);if(saveError){setError(saveError.message);return;}setNotice("Subscription plan saved. Changes are recorded in the platform audit log.");setEditor(false);await load();
 }

 function editSubscription(subscription:Subscription){
  const restaurant=restaurants.find(row=>row.id===subscription.restaurant_id);
  setSubscriptionEditor({restaurantId:subscription.restaurant_id,restaurantName:restaurant?.name??"Restaurant",planId:subscription.plan_id,status:subscription.status,periodEnd:dateInput(subscription.current_period_end),note:""});
 }
 async function saveSubscription(event:FormEvent){
  event.preventDefault();const current=subscriptionEditor;const supabase=getSupabaseBrowserClient();if(!current||!supabase||!admin||subscriptionBusy)return;
  const note=current.note.trim();if(note.length<5||note.length>500){setError("Enter an audit reason between 5 and 500 characters.");return;}
  const periodEnd=current.periodEnd?new Date(current.periodEnd+"T23:59:59+05:30").toISOString():null;
  if(["active","trialing"].includes(current.status)&&(!periodEnd||new Date(periodEnd)<=new Date())){setError("Active and trial subscriptions need a future expiry date.");return;}
  if(!window.confirm("Apply "+current.status+" subscription settings for "+current.restaurantName+"? This changes the restaurant's workspace access according to its subscription status."))return;
  setSubscriptionBusy(true);setError("");setNotice("");
  const {data,error:rpcError}=await supabase.rpc("platform_manage_subscription",{p_restaurant_id:current.restaurantId,p_plan_id:current.planId,p_status:current.status,p_period_end:periodEnd,p_admin_note:note});
  setSubscriptionBusy(false);
  if(rpcError){setError(rpcError.message);return;}
  const result=(data??{}) as {ok?:boolean;status?:string};
  if(!result.ok){setError("Subscription was not changed. Refresh and try again.");return;}
  setSubscriptionEditor(null);setNotice(current.restaurantName+" subscription updated to "+current.status+". The action was recorded in the platform audit trail.");await load();
 }
 async function saveBillingSettings(){const supabase=getSupabaseBrowserClient();if(!supabase)return;setSettingsSaving(true);setError("");setNotice("");
  if(!/^[A-Za-z0-9._-]{2,128}@[A-Za-z]{2,32}$/.test(billingSettings.upi_id.trim())){setSettingsSaving(false);setError("Enter a valid UPI ID, for example business@upi.");return;}
  let nextQrUrl=billingSettings.qr_image_url.trim();const previousQrUrl=billingSettings.qr_image_url;let uploadedQrPath="";
  if(qrUpload){
   const mimeToExtension:Record<string,string>={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"};
   const extension=mimeToExtension[qrUpload.type];
   if(!extension||qrUpload.size>2*1024*1024){setSettingsSaving(false);setError("QR image must be JPG, PNG or WebP and no larger than 2 MB.");return;}
   const objectPath="platform/payment-qr-"+crypto.randomUUID()+"."+extension;
   const {error:uploadError}=await supabase.storage.from("tapmenu-platform-assets").upload(objectPath,qrUpload,{upsert:false,contentType:qrUpload.type,cacheControl:"3600"});
   if(uploadError){setSettingsSaving(false);setError("QR upload failed: "+uploadError.message);return;}
   uploadedQrPath=objectPath;nextQrUrl=supabase.storage.from("tapmenu-platform-assets").getPublicUrl(objectPath).data.publicUrl;
  }
  if(nextQrUrl&&!nextQrUrl.toLowerCase().startsWith("https://")){setSettingsSaving(false);setError("QR image URL must use HTTPS, or upload the QR image directly.");return;}
  const {data:saved,error:e}=await supabase.from("platform_billing_settings").update({...billingSettings,qr_image_url:nextQrUrl,updated_at:new Date().toISOString()}).eq("id",true).select("id").maybeSingle();
  setSettingsSaving(false);if(e){if(uploadedQrPath)await supabase.storage.from("tapmenu-platform-assets").remove([uploadedQrPath]);setError(e.message);return;}if(!saved){if(uploadedQrPath)await supabase.storage.from("tapmenu-platform-assets").remove([uploadedQrPath]);setError("Billing settings were not updated. Check admin permission and try again.");return;}
  const storageMarker="/storage/v1/object/public/tapmenu-platform-assets/";
  const oldStoredPath=previousQrUrl.includes(storageMarker)?decodeURIComponent(previousQrUrl.split(storageMarker)[1].split("?")[0]):"";
  if(qrUpload&&oldStoredPath.startsWith("platform/"))await supabase.storage.from("tapmenu-platform-assets").remove([oldStoredPath]);
  setQrUpload(null);setQrUploadPreview("");setQrImageFailed(false);setNotice("UPI ID, payment QR and WhatsApp settings saved. Owner billing now generates a plan-specific QR with the exact amount prefilled.");await load();
 }
 async function reviewPayment(payment:PaymentSubmission,decision:"approve"|"reject"){const supabase=getSupabaseBrowserClient();if(!supabase)return;
  const note=(paymentNotes[payment.id]??payment.admin_note??"").trim();
  if(decision==="reject"&&!note){setError("Add an admin note explaining why this payment is rejected.");return;}
  const confirmed=window.confirm((decision==="approve"?"Verify this payment and activate the selected subscription?":"Reject this payment submission?"));
  if(!confirmed)return;
  setPaymentBusy(payment.id);setError("");setNotice("");
  const {error:e}=await supabase.rpc("platform_review_billing_payment",{p_submission_id:payment.id,p_decision:decision,p_admin_note:note});
  setPaymentBusy("");if(e){setError(e.message);return;}setNotice(decision==="approve"?"Payment verified. Subscription activated successfully.":"Payment submission rejected.");await load();
 }
 function exportPaymentQueue(){
  const headers=["Restaurant","Restaurant slug","Plan","Billing interval","Amount INR","UTR / reference","Status","Submitted at","Customer note","Admin note"];
  const cell=(value:unknown)=>{let valueText=String(value??"");const first=valueText.charAt(0);if(["=","+","-","@"].includes(first)||valueText.charCodeAt(0)===9||valueText.charCodeAt(0)===13)valueText=String.fromCharCode(39)+valueText;return '"'+valueText.replace(/"/g,'""')+'"';};
  const rows=filteredPayments.map(p=>[p.restaurants?.name??p.restaurant_id,p.restaurants?.slug??"",p.subscription_plans?.name??"",p.subscription_plans?.billing_interval??"",((p.amount_paise||0)/100).toFixed(2),p.utr_reference,p.status,p.created_at,p.customer_note,p.admin_note]);
  const csv=String.fromCharCode(65279)+[headers,...rows].map(row=>row.map(cell).join(",")).join(String.fromCharCode(13,10));
  const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8;"}));const a=document.createElement("a");a.href=url;a.download="tapmenu-payment-verification.csv";a.click();URL.revokeObjectURL(url);
 }
 async function setTenantStatus(restaurant:Restaurant){
  const supabase=getSupabaseBrowserClient();if(!supabase||!admin||saving)return;
  const nextStatus=restaurant.status==="suspended"?"active":"suspended";
  const reason=window.prompt(nextStatus==="suspended"?"Reason for suspending "+restaurant.name+" (required):":"Reason for restoring "+restaurant.name+" (required):");
  if(reason===null)return;
  const cleanReason=reason.trim();
  if(cleanReason.length<5){setError("Enter an audit reason of at least 5 characters.");return;}
  if(cleanReason.length>500){setError("Keep the audit reason under 500 characters.");return;}
  if(!window.confirm(nextStatus==="suspended"?"Suspend "+restaurant.name+"? This may interrupt guest ordering and workspace operations.":"Restore "+restaurant.name+" to active status?"))return;
  setSaving(true);setError("");setNotice("");
  const {data,error:e}=await supabase.rpc("platform_set_restaurant_status",{p_restaurant_id:restaurant.id,p_status:nextStatus,p_admin_note:cleanReason});
  setSaving(false);
  if(e){setError(e.message);return;}
  const result=(data??{}) as {ok?:boolean;status?:string};
  if(!result.ok){setError("The restaurant status was not changed. Refresh and try again.");return;}
  setRestaurants(rows=>rows.map(row=>row.id===restaurant.id?{...row,status:result.status??nextStatus}:row));
  setNotice(restaurant.name+" is now "+nextStatus+". The action was recorded in the platform audit trail.");
  await load();
 }
 async function managePlatformAdmin(email:string,grant:boolean){
  const supabase=getSupabaseBrowserClient();if(!supabase||!admin||adminBusy)return;
  const reason=window.prompt((grant?"Reason for granting":"Reason for revoking")+" platform admin access (required):");
  if(reason===null)return;
  const cleanReason=reason.trim();
  if(cleanReason.length<5||cleanReason.length>500){setError("Enter an audit reason between 5 and 500 characters.");return;}
  if(!window.confirm((grant?"Grant":"Revoke")+" Super Admin access for "+email+"?"))return;
  setAdminBusy(email);setError("");setNotice("");
  const {data,error:e}=await supabase.rpc("platform_manage_admin",{p_email:email,p_is_admin:grant,p_admin_note:cleanReason});
  setAdminBusy("");
  if(e){setError(e.message);return;}
  const result=(data??{}) as {ok?:boolean;changed?:boolean};
  if(!result.ok){setError("Platform administrator access was not changed.");return;}
  setNotice(result.changed?(grant?"Platform administrator access granted.":"Platform administrator access revoked."):"No change was needed.");
  if(grant)setAdminEmail("");
  await load();
 }
 async function updateRequest(request:BillingRequest,status:string){const supabase=getSupabaseBrowserClient();if(!supabase)return;setRequestBusy(request.id);setError("");const reply=replyDrafts[request.id]??request.reply??"";const {data:updated,error:e}=await supabase.from("support_requests").update({status,reply}).eq("id",request.id).select("id").maybeSingle();setRequestBusy("");if(e){setError(e.message);return;}if(!updated){setError("The support request was not updated. Verify platform permissions and refresh.");return;}setRequests(current=>current.map(row=>row.id===request.id?{...row,status,reply}:row));setNotice("Billing request updated.");}
 if(loading)return <main className="auth-loading"><div className="auth-loading-mark">t.</div><span>Opening TapMenu Control Centre…</span></main>;
 return <main className="saas-page"><header className="saas-topbar"><div className="saas-brand"><span className="saas-brand-mark">t.</span>tapmenu<span className="period">.</span><span style={{fontSize:8,letterSpacing:1.2,color:"#d9b5c0",marginLeft:5}}>CONTROL CENTRE</span></div><div className="saas-top-actions"><button onClick={()=>void load()}><RefreshCw size={13}/> Refresh</button><button onClick={async()=>{await getSupabaseBrowserClient()?.auth.signOut();router.replace("/login");}}><LogOut size={13}/> Sign out</button></div></header>
 <div className="saas-wrap" id="overview"><div className="saas-eyebrow">PLATFORM OPERATIONS / SUPER ADMIN</div><h1 className="saas-title">Your SaaS business, <span style={{color:"#a62d49"}}>at a glance.</span></h1><p className="saas-subtitle">Manage restaurant tenants, subscription catalogue and platform activity from one secure console.</p>
 {error&&<div className="saas-alert error">{error}</div>}{notice&&<div className="saas-alert success">{notice}</div>}
 <nav className="platform-quick-actions" aria-label="Super Admin quick actions">
  <a href="#tenants"><Store size={15}/> Restaurants</a><a href="#plans"><CreditCard size={15}/> Add / edit plans</a><a href="#subscriptions"><Activity size={15}/> Subscriptions</a><a href="#payment-setup"><QrCode size={15}/> Payment QR</a><a href="#payments"><ShieldCheck size={15}/> Verify payments</a><a href="#admins"><Users size={15}/> Admin access</a><a href="#audit"><ArrowDownToLine size={15}/> Audit & export</a>
 </nav>
 <div className="platform-kpis">
  <article className="platform-kpi"><span>TOTAL RESTAURANTS</span><strong>{restaurants.length}</strong><small>Registered tenant workspaces</small></article>
  <article className="platform-kpi"><span>ACTIVE SUBSCRIPTIONS</span><strong>{activeSubs.length}</strong><small>Paid subscriptions in good standing</small></article>
  <article className="platform-kpi"><span>MONTHLY RECURRING REVENUE</span><strong>{money(mrr)}</strong><small>Annual plans normalised monthly</small></article>
  <article className="platform-kpi"><span>LIVE PLANS</span><strong>{plans.filter(p=>p.is_active).length}</strong><small>Publicly available plan options</small></article>
  <article className="platform-kpi"><span>TRIAL WORKSPACES</span><strong>{subscriptionCounts.trial}</strong><small>Currently in trial</small></article>
  <article className="platform-kpi"><span>SUSPENDED TENANTS</span><strong>{restaurants.filter(r=>r.status==="suspended").length}</strong><small>Workspace access paused</small></article>
  <article className="platform-kpi"><span>EXPIRED / ENDED</span><strong>{subscriptionCounts.expired}</strong><small>Require renewal or review</small></article>
 </div>
 <section className="platform-panel" id="platform-health" style={{marginTop:14}}>
  <div className="platform-panel-head"><div><h2><Activity size={16} style={{verticalAlign:"-3px",marginRight:7}}/>Business health & action centre</h2><p>Prioritised operational signals from the latest data loaded into this console</p></div><span className="saas-pill">Live snapshot</span></div>
  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(210px,1fr))",gap:12}}>
   <div style={{border:"1px solid #f0e8eb",borderRadius:11,padding:13}}>
    <strong style={{fontSize:11,color:"#6e5961"}}>Needs attention</strong>
    <div style={{display:"grid",gap:9,marginTop:10,fontSize:10}}>
     <div style={{display:"flex",justifyContent:"space-between",gap:8}}><span>Pending payment reviews</span><strong>{pendingPayments.length}</strong></div>
     <div style={{display:"flex",justifyContent:"space-between",gap:8}}><span>Oldest payment waiting</span><strong>{pendingPayments.length?oldestPendingHours+"h":"—"}</strong></div>
     <div style={{display:"flex",justifyContent:"space-between",gap:8}}><span>Past-due / expired access</span><strong>{overdueSubscriptions.length}</strong></div>
     <div style={{display:"flex",justifyContent:"space-between",gap:8}}><span>Trials ending in 7 days</span><strong>{trialsEndingSoon.length}</strong></div>
     <div style={{display:"flex",justifyContent:"space-between",gap:8}}><span>Open support requests</span><strong>{openSupportCount}</strong></div>
     <div style={{display:"flex",justifyContent:"space-between",gap:8}}><span>Duplicate pending UTRs</span><strong style={{color:duplicatePendingUtrs.size?"#a15b22":"inherit"}}>{duplicatePendingUtrs.size}</strong></div>
    </div>
    <div style={{display:"flex",gap:7,flexWrap:"wrap",marginTop:12}}>
     <a className="saas-button secondary" href="#payments">Review payments</a><a className="saas-button secondary" href="#subscriptions">Manage renewals</a><a className="saas-button secondary" href="#support">Open support</a>
    </div>
   </div>
   <div style={{border:"1px solid #f0e8eb",borderRadius:11,padding:13}}>
    <strong style={{fontSize:11,color:"#6e5961"}}>Renewal pipeline</strong>
    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginTop:12}}>
     <div><small className="saas-eyebrow">NEXT 7 DAYS</small><strong style={{display:"block",font:"800 22px Manrope",marginTop:4}}>{renewalsDue7Days.length}</strong></div>
     <div><small className="saas-eyebrow">NEXT 30 DAYS</small><strong style={{display:"block",font:"800 22px Manrope",marginTop:4}}>{renewalsDue30Days.length}</strong></div>
    </div>
    <div style={{height:1,background:"#f0e8eb",margin:"12px 0"}}/>
    <small className="saas-eyebrow">VERIFIED MANUAL PAYMENTS · LAST 30 DAYS</small>
    <strong style={{display:"block",font:"800 22px Manrope",marginTop:4}}>{money(verifiedRevenue30d)}</strong>
    <div style={{fontSize:9,color:"#95878d",marginTop:5}}>{paymentApprovalRate===null?"No resolved payment reviews yet":paymentApprovalRate+"% approval rate"} · based on latest {payments.length} loaded submissions</div>
    <p className="saas-note" style={{marginTop:10}}>MRR above is an estimated recurring run-rate, not collected cash. Payment totals use the latest 50 records loaded by this page.</p>
   </div>
  </div>
 </section>
 <div className="platform-grid">
  <section className="platform-panel" id="tenants"><div className="platform-panel-head"><div><h2><Building2 size={16} style={{verticalAlign:"-3px",marginRight:7}}/>Restaurant tenants</h2><p>Every restaurant account registered on TapMenu</p></div><span className="saas-pill">{restaurants.length} tenants</span></div>
   <div style={{display:"flex",gap:7,flexWrap:"wrap",marginBottom:10}}><span className="saas-pill">{filtered.length} matching</span><span className="saas-pill active">{restaurants.filter(r=>r.status==="active").length} active</span><span className="saas-pill">{restaurants.filter(r=>r.status!=="active").length} other status</span></div>
   <div style={{display:"grid",gridTemplateColumns:"minmax(160px,1fr) minmax(120px,160px) auto",gap:8,marginBottom:12}}>
    <input aria-label="Search restaurants" placeholder="Search restaurant or slug…" value={query} onChange={e=>setQuery(e.target.value)} style={{width:"100%",height:36,border:"1px solid #eee5e8",borderRadius:8,padding:"0 10px",fontSize:10}}/>
    <select aria-label="Filter restaurant status" value={tenantStatusFilter} onChange={e=>setTenantStatusFilter(e.target.value)} style={{height:36,border:"1px solid #eee5e8",borderRadius:8,padding:"0 8px",fontSize:10,background:"#fff"}}><option value="all">All statuses</option><option value="pending">Pending</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="cancelled">Cancelled</option></select>
    <button className="saas-button secondary" onClick={exportTenants} disabled={!filtered.length}><ArrowDownToLine size={13}/> Export</button>
   </div>
   <div className="platform-table-wrap"><table className="platform-table"><thead><tr><th>RESTAURANT</th><th>STATUS</th><th>JOINED</th><th>SUBSCRIPTION</th><th>ACCESS CONTROL</th></tr></thead><tbody>{filtered.map(r=>{const s=subscriptions.find(x=>x.restaurant_id===r.id);const isSuspended=r.status==="suspended";return <tr key={r.id}><td><strong>{r.name}</strong><small>/{r.slug}</small></td><td><span className={"saas-pill "+(r.status==="active"?"active":isSuspended?"expired":"")}>{r.status}</span></td><td>{date(r.created_at)}</td><td>{s?<><strong>{s.subscription_plans?.name??"Plan"}</strong><small>{s.status} · until {date(s.current_period_end)}</small></>:"—"}</td><td>{(r.status==="active"||isSuspended)?<button className={"saas-button "+(isSuspended?"":"secondary")} disabled={saving} onClick={()=>void setTenantStatus(r)}>{saving?"Saving…":isSuspended?"Restore":"Suspend"}</button>:<span className="saas-note">No action for {r.status}</span>}</td></tr>})}</tbody></table>{filtered.length===0&&<div className="saas-empty">No restaurant tenants yet. New customers will appear here after signup.</div>}</div>
  </section>
  <section className="platform-panel" id="plans"><div className="platform-panel-head"><div><h2><CreditCard size={16} style={{verticalAlign:"-3px",marginRight:7}}/>Subscription catalogue</h2><p>Control monthly and yearly pricing and product limits</p></div><div style={{display:"flex",gap:7,flexWrap:"wrap"}}><button className="saas-button secondary" onClick={exportPlans} disabled={!filteredPlans.length}><ArrowDownToLine size={13}/> Export</button><button className="saas-button" onClick={()=>editPlan()}><Plus size={14}/> New plan</button></div></div>
   <div style={{display:"grid",gridTemplateColumns:"minmax(140px,1fr) minmax(120px,150px)",gap:8,marginBottom:10}}><input aria-label="Search plans" placeholder="Search plan name or code…" value={planQuery} onChange={e=>setPlanQuery(e.target.value)} style={{height:35,border:"1px solid #eee5e8",borderRadius:8,padding:"0 9px",fontSize:10}}/><select aria-label="Filter plan visibility" value={planFilter} onChange={e=>setPlanFilter(e.target.value)} style={{height:35,border:"1px solid #eee5e8",borderRadius:8,padding:"0 8px",fontSize:10,background:"#fff"}}><option value="all">All plans</option><option value="active">Active</option><option value="inactive">Hidden</option></select></div>
   <div style={{display:"grid",gap:9}}>{filteredPlans.length===0?<div className="saas-empty">No plans match this filter.</div>:filteredPlans.map(p=><article key={p.id} style={{border:"1px solid #f0e8eb",borderRadius:11,padding:12,display:"flex",justifyContent:"space-between",gap:10,alignItems:"center"}}><div><strong style={{fontSize:11}}>{p.name}</strong><div style={{fontSize:9,color:"#95878d",marginTop:3}}>{p.code} · {p.billing_interval} · {p.is_active?"Visible":"Hidden"}</div><div style={{font:"800 17px Manrope",marginTop:5}}>{money(p.price_paise)} <small style={{font:"500 9px 'DM Sans'",color:"#988b90"}}>/{p.billing_interval}</small></div></div><button className="saas-button secondary" onClick={()=>editPlan(p)}>Edit</button></article>)}</div>
   <p className="saas-note" style={{marginTop:13}}>Prices are stored in paise. Editing a plan changes its catalogue terms; existing subscription records retain their current plan link.</p>
  </section>
 </div>
 <section className="platform-panel" id="subscriptions" style={{marginTop:16}}><div className="platform-panel-head"><div><h2><CreditCard size={16} style={{verticalAlign:"-3px",marginRight:7}}/>Subscription operations</h2><p>All loaded subscription records across restaurant tenants</p></div><button className="saas-button secondary" onClick={exportSubscriptions} disabled={!filteredSubscriptions.length}><ArrowDownToLine size={13}/> Export CSV</button></div>
  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(130px,1fr))",gap:9,marginBottom:12}}>
   <article style={{border:"1px solid #f0e8eb",borderRadius:9,padding:11}}><small className="saas-eyebrow">ACTIVE</small><strong style={{display:"block",font:"800 18px Manrope",marginTop:5}}>{subscriptionCounts.active}</strong></article>
   <article style={{border:"1px solid #f0e8eb",borderRadius:9,padding:11}}><small className="saas-eyebrow">TRIAL</small><strong style={{display:"block",font:"800 18px Manrope",marginTop:5}}>{subscriptionCounts.trial}</strong></article>
   <article style={{border:"1px solid #f0e8eb",borderRadius:9,padding:11}}><small className="saas-eyebrow">EXPIRED / ENDED</small><strong style={{display:"block",font:"800 18px Manrope",marginTop:5}}>{subscriptionCounts.expired}</strong></article>
   <article style={{border:"1px solid #f0e8eb",borderRadius:9,padding:11}}><small className="saas-eyebrow">PAUSED</small><strong style={{display:"block",font:"800 18px Manrope",marginTop:5}}>{subscriptionCounts.paused}</strong></article><article style={{border:"1px solid #f0e8eb",borderRadius:9,padding:11}}><small className="saas-eyebrow">CANCELLED</small><strong style={{display:"block",font:"800 18px Manrope",marginTop:5}}>{subscriptionCounts.cancelled}</strong></article><article style={{border:"1px solid #f0e8eb",borderRadius:9,padding:11}}><small className="saas-eyebrow">RECORDS LOADED</small><strong style={{display:"block",font:"800 18px Manrope",marginTop:5}}>{subscriptions.length}</strong></article>
  </div>
  <div style={{display:"grid",gridTemplateColumns:"minmax(180px,1fr) minmax(140px,190px)",gap:8,marginBottom:10}}><input aria-label="Search subscriptions" placeholder="Search restaurant, plan or status…" value={subscriptionQuery} onChange={e=>setSubscriptionQuery(e.target.value)} style={{width:"100%",height:36,border:"1px solid #eee5e8",borderRadius:8,padding:"0 10px",fontSize:10}}/><select aria-label="Filter subscription status" value={subscriptionStatusFilter} onChange={e=>setSubscriptionStatusFilter(e.target.value)} style={{height:36,border:"1px solid #eee5e8",borderRadius:8,padding:"0 8px",fontSize:10,background:"#fff"}}><option value="all">All subscription states</option><option value="active">Active</option><option value="trialing">Trial</option><option value="past_due">Past due</option><option value="paused">Paused</option><option value="cancelled">Cancelled</option><option value="expired">Expired</option></select></div>
  {filteredSubscriptions.length===0?<div className="saas-empty">No subscription records match this search.</div>:<div className="platform-table-wrap"><table className="platform-table"><thead><tr><th>RESTAURANT</th><th>PLAN</th><th>STATUS</th><th>STARTED</th><th>PERIOD END</th><th>MANAGE</th></tr></thead><tbody>{filteredSubscriptions.map(s=>{const r=restaurants.find(x=>x.id===s.restaurant_id);const expired=s.current_period_end!==null&&new Date(s.current_period_end)<=new Date();return <tr key={s.id}><td><strong>{r?.name??"Unknown restaurant"}</strong><small>{r?.slug??s.restaurant_id}</small></td><td><strong>{s.subscription_plans?.name??"Plan"}</strong><small>{s.subscription_plans?.billing_interval??""} · {money(s.subscription_plans?.price_paise??0)}</small></td><td><span className={"saas-pill "+(s.status==="active"&&!expired?"active":expired||s.status==="expired"?"expired":"trialing")}>{expired?"expired":s.status}</span></td><td>{date(s.starts_at)}</td><td>{date(s.current_period_end)}</td><td><button className="saas-button secondary" onClick={()=>editSubscription(s)}>Manage</button></td></tr>;})}</tbody></table></div>}
 </section>
 <section className="platform-panel" id="audit" style={{marginTop:16}}><div className="platform-panel-head"><div><h2><Activity size={16} style={{verticalAlign:"-3px",marginRight:7}}/>Platform audit trail</h2><p>Latest 100 administrative and onboarding events · actor attribution and searchable IDs</p></div><div style={{display:"flex",gap:7,alignItems:"center"}}><button className="saas-button secondary" onClick={exportAudit} disabled={!filteredAudit.length}><ArrowDownToLine size={13}/> Export</button><ShieldCheck size={19} color="#9b3150"/></div></div>
  <input aria-label="Search audit events" placeholder="Search action, object or reference…" value={auditQuery} onChange={e=>setAuditQuery(e.target.value)} style={{width:"100%",height:35,border:"1px solid #eee5e8",borderRadius:8,padding:"0 10px",fontSize:10,marginBottom:10}}/>
  {filteredAudit.length===0?<div className="saas-empty">No platform events match this search.</div>:<div className="platform-table-wrap"><table className="platform-table"><thead><tr><th>EVENT</th><th>ACTOR USER ID</th><th>OBJECT</th><th>REFERENCE / NOTE</th><th>WHEN</th></tr></thead><tbody>{filteredAudit.map(a=><tr key={a.id}><td><strong>{a.action.replaceAll("."," · ")}</strong></td><td><small>{a.actor_user_id??"System / unavailable"}</small></td><td>{a.target_type}</td><td>{a.target_id??"—"}{typeof a.metadata?.admin_note==="string"&&a.metadata.admin_note.trim()&&<small style={{display:"block",maxWidth:240,whiteSpace:"normal"}}>{a.metadata.admin_note}</small>}</td><td>{date(a.created_at)}</td></tr>)}</tbody></table></div>}
 </section>


 <section className="platform-panel" id="admins" style={{marginTop:16}}>
  <div className="platform-panel-head"><div><h2><Users size={16} style={{verticalAlign:"-3px",marginRight:7}}/>Platform administrator access</h2><p>Grant or revoke control-centre access for existing verified TapMenu accounts</p></div><span className={"saas-pill "+(adminAccessAvailable?"active":"")}>{adminAccessAvailable?`${platformAdmins.length} admins`:"Admin count unavailable"}</span></div>
  {!adminAccessAvailable?<div className="saas-alert error">Admin access management is unavailable because the public RPC is missing from the database schema cache. Refresh the page. If the issue continues, verify that the platform_list_admins and platform_manage_admin RPCs are exposed to authenticated users. {adminAccessError&&<small style={{display:"block",marginTop:6}}>{adminAccessError}</small>}</div>:<>
   <div style={{display:"grid",gridTemplateColumns:"minmax(180px,1fr) auto",gap:9,alignItems:"end",marginBottom:14}}>
    <label style={{fontSize:10,color:"#7c6870"}}>Existing verified account email<input type="email" value={adminEmail} onChange={e=>setAdminEmail(e.target.value)} placeholder="admin@example.com" style={{display:"block",width:"100%",height:38,border:"1px solid #eee5e8",borderRadius:8,padding:"0 10px",marginTop:5}}/></label>
    <button className="saas-button" disabled={!adminEmail.trim()||Boolean(adminBusy)} onClick={()=>void managePlatformAdmin(adminEmail.trim().toLowerCase(),true)}><Plus size={13}/> Grant access</button>
   </div>
   <p className="saas-note">The account must already exist, have a verified email and be enabled. New users must sign up and verify their email first. Every change requires a reason and is written to the platform audit trail. The last admin and your own account cannot be removed from this panel.</p>
   <div className="platform-table-wrap"><table className="platform-table"><thead><tr><th>ADMIN ACCOUNT</th><th>ACCOUNT STATUS</th><th>ADDED</th><th>USER ID</th><th>ACCESS</th></tr></thead><tbody>{platformAdmins.map(a=><tr key={a.user_id}><td><strong>{a.email??"Unknown email"}</strong></td><td><span className={"saas-pill "+(a.account_enabled&&a.email_verified?"active":"expired")}>{a.account_enabled?"Enabled":"Disabled"} · {a.email_verified?"Verified":"Unverified"}</span></td><td>{date(a.created_at)}</td><td><small>{a.user_id}</small></td><td><button className="saas-button secondary" disabled={Boolean(adminBusy)||platformAdmins.length<=1} onClick={()=>void managePlatformAdmin(a.email??"",false)}>{adminBusy===a.email?"Saving…":"Revoke"}</button></td></tr>)}</tbody></table>{platformAdmins.length===0&&<div className="saas-empty">No platform administrator accounts were returned.</div>}</div>
  </>}
 </section>

 <section className="platform-panel" id="payment-setup" style={{marginTop:16}}><div className="platform-panel-head"><div><h2><QrCode size={16} style={{verticalAlign:"-3px",marginRight:7}}/>UPI Intent & QR setup</h2><p>Configure the UPI account and payment support shown to restaurant owners</p></div><span className="saas-pill">UPI / QR</span></div>
  <div style={{display:"grid",gridTemplateColumns:"minmax(180px,240px) 1fr",gap:18,alignItems:"start"}}>
   <div style={{background:"#fbf8f7",border:"1px dashed #e7dce0",borderRadius:12,minHeight:190,padding:12,display:"grid",placeItems:"center"}}>{qrUploadPreview||billingSettings.qr_image_url?(!qrImageFailed?<img src={qrUploadPreview||billingSettings.qr_image_url} alt="Configured TapMenu payment QR" onError={()=>setQrImageFailed(true)} onLoad={()=>setQrImageFailed(false)} style={{width:"100%",maxWidth:210,aspectRatio:"1",objectFit:"contain"}}/>:<div style={{textAlign:"center",color:"#a62d49",fontSize:10}}><QrCode size={28}/><p>QR image could not load. Upload a fresh image.</p></div>):<div style={{textAlign:"center",color:"#9a8c92",fontSize:10}}><QrCode size={28}/><p>Upload your payment QR to preview it here</p></div>}</div>
   <div className="saas-form">
    <label>Platform UPI ID<input required value={billingSettings.upi_id} onChange={e=>setBillingSettings(v=>({...v,upi_id:e.target.value.trim()}))} placeholder="business@upi"/><small style={{fontSize:9,color:"#8d7b81"}}>The same account receives all TapMenu plan payments. Owners see this ID and a QR with their selected plan amount prefilled.</small></label><label>WhatsApp number (with country code)<input value={billingSettings.whatsapp_number} onChange={e=>setBillingSettings(v=>({...v,whatsapp_number:e.target.value}))} placeholder="91XXXXXXXXXX"/></label>
    <label>Upload QR image (recommended)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const file=e.target.files?.[0]??null;setQrUpload(file);setQrImageFailed(false);setQrUploadPreview(file?URL.createObjectURL(file):"");}}/><small style={{fontSize:9,color:"#8d7b81"}}>JPG, PNG or WebP · max 2 MB · uploads securely to TapMenu platform storage</small></label><label>Or use an HTTPS QR image URL<input type="url" value={billingSettings.qr_image_url} onChange={e=>{setBillingSettings(v=>({...v,qr_image_url:e.target.value}));setQrUpload(null);setQrUploadPreview("");setQrImageFailed(false);}} placeholder="https://…"/></label>
    <label>Instructions for customers<textarea value={billingSettings.payment_instructions} onChange={e=>setBillingSettings(v=>({...v,payment_instructions:e.target.value}))} placeholder="Scan QR, pay and submit UTR"/></label>
    <div><button className="saas-button" disabled={settingsSaving} onClick={()=>void saveBillingSettings()}>{settingsSaving?<><LoaderCircle size={13}/> Saving…</>:<><Check size={13}/> Save payment settings</>}</button></div>
   </div>
  </div>
  <p className="saas-note" style={{marginTop:12}}>The uploaded static QR remains available as a fallback. Owner checkout uses the UPI ID above to generate a fresh plan-specific QR and UPI Intent with the selected amount prefilled. UPI apps may still let customers edit the amount.</p>
 </section>
 <section className="platform-panel" id="payments" style={{marginTop:16}}><div className="platform-panel-head"><div><h2><ShieldCheck size={16} style={{verticalAlign:"-3px",marginRight:7}}/>Payment verification queue</h2><p>Phone alerts are unverified review signals only; independently verify bank credits before activating a plan</p></div><div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}><span className="saas-pill trialing">{payments.filter(p=>p.status==="pending").length} pending</span><button className="saas-button secondary" onClick={exportPaymentQueue} disabled={!filteredPayments.length}><ArrowDownToLine size={13}/> Export CSV</button></div></div>
  <p className="saas-note" style={{margin:"0 0 12px"}}>The companion records possible matching phone alerts for review only. Alerts never activate subscriptions. Independently verify the bank credit before approving; ambiguous or unverified alerts must remain pending.</p>
  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",gap:9,marginBottom:12}}>
   <article style={{border:"1px solid #f0e8eb",borderRadius:9,padding:11}}><small className="saas-eyebrow">OPEN REQUEST VALUE</small><strong style={{display:"block",font:"800 17px Manrope",marginTop:5}}>{money(pendingPaymentAmount)}</strong></article>
   <article style={{border:"1px solid #f0e8eb",borderRadius:9,padding:11}}><small className="saas-eyebrow">OLDEST PENDING</small><strong style={{display:"block",font:"800 17px Manrope",marginTop:5}}>{oldestPendingHours}h</strong></article>
   <article style={{border:"1px solid #f0e8eb",borderRadius:9,padding:11}}><small className="saas-eyebrow">DUPLICATE UTRS</small><strong style={{display:"block",font:"800 17px Manrope",marginTop:5}}>{duplicatePendingUtrs.size}</strong></article>
  </div>
  <div style={{display:"grid",gridTemplateColumns:"minmax(180px,1fr) minmax(150px,220px)",gap:9,marginBottom:12}}><input aria-label="Search payment submissions" placeholder="Search restaurant, UTR or plan…" value={paymentQuery} onChange={e=>setPaymentQuery(e.target.value)} style={{height:36,border:"1px solid #eee5e8",borderRadius:8,padding:"0 10px",fontSize:10}}/><select aria-label="Filter payment status" value={paymentFilter} onChange={e=>setPaymentFilter(e.target.value)} style={{height:36,border:"1px solid #eee5e8",borderRadius:8,padding:"0 10px",fontSize:10,background:"#fff"}}><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="all">All statuses</option></select></div>
  {payments.length===0?<div className="saas-empty">No QR/UPI payment submissions yet.</div>:filteredPayments.length===0?<div className="saas-empty">No payment submissions match this search or status filter.</div>:<div style={{display:"grid",gap:11}}>{filteredPayments.map(p=><article key={p.id} style={{border:"1px solid #f0e8eb",borderRadius:12,padding:14}}>
   <div style={{display:"flex",justifyContent:"space-between",gap:10,alignItems:"center",flexWrap:"wrap"}}><div><strong style={{fontSize:12}}>{p.restaurants?.name??p.restaurant_id}</strong><div style={{fontSize:9,color:"#94878d",marginTop:3}}>{p.subscription_plans?.name??"Plan"} · {p.subscription_plans?.billing_interval??""} · {date(p.created_at)}</div></div><span className={"saas-pill "+(p.status==="approved"?"active":p.status==="rejected"?"expired":"trialing")}>{p.customer_note?.includes("[TAPMENU_NOTIFICATION_AMBIGUOUS:")&&p.status==="pending"?"Phone alert · manual match required":p.customer_note?.startsWith("[TAPMENU_NOTIFICATION_ALERT]")&&p.status==="pending"?"Phone alert · verify bank credit":p.customer_note?.startsWith("[TAPMENU_UPI_INTENT_REQUEST]")&&p.status==="pending"?"UPI request · awaiting alert":p.status}</span></div>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(130px,1fr))",gap:10,margin:"12px 0"}}><div><small className="saas-eyebrow">AMOUNT</small><strong style={{display:"block",marginTop:4}}>{money(p.amount_paise)}</strong></div><div><small className="saas-eyebrow">UTR / REFERENCE</small><strong style={{display:"block",marginTop:4,wordBreak:"break-all"}}>{p.utr_reference}</strong>{duplicatePendingUtrs.has(p.utr_reference.trim().toLowerCase())&&<small style={{display:"block",color:"#a15b22",marginTop:5}}>Duplicate pending UTR — hold approval until independently checked</small>}</div></div>
   {p.customer_note&&<p style={{fontSize:10,color:"#786970"}}>{p.customer_note}</p>}
   {p.proof_url&&<a className="saas-link" href={p.proof_view_url||(/^https:\/\//i.test(p.proof_url)?p.proof_url:undefined)} target="_blank" rel="noreferrer">Open payment proof</a>}
   {p.status==="pending"&&<><label style={{display:"grid",gap:6,fontSize:9,color:"#87777e",marginTop:10}}>Admin note<textarea value={paymentNotes[p.id]??""} onChange={e=>setPaymentNotes(v=>({...v,[p.id]:e.target.value}))} placeholder="Optional verification note" style={{width:"100%",minHeight:48,border:"1px solid #eee5e8",borderRadius:8,padding:9,font:"10px 'DM Sans'"}}/></label><div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:10}}><button className="saas-button" disabled={paymentBusy===p.id} onClick={()=>void reviewPayment(p,"approve")}>{paymentBusy===p.id?"Processing…":"Verify & activate subscription"}</button><button className="saas-button secondary" disabled={paymentBusy===p.id} onClick={()=>void reviewPayment(p,"reject")}>{"Reject payment"}</button></div></>}
   {p.admin_note&&p.status!=="pending"&&<p className="saas-note" style={{marginTop:8}}>Admin note: {p.admin_note}</p>}
  </article>)}</div>}
 </section>

 <section className="platform-panel" id="support" style={{marginTop:16}}><div className="platform-panel-head"><div><h2><CreditCard size={16} style={{verticalAlign:"-3px",marginRight:7}}/>Sales & billing requests</h2><p>Restaurant owners requesting subscription upgrades or assistance</p></div><div style={{display:"flex",gap:7,alignItems:"center",flexWrap:"wrap"}}><span className="saas-pill">{requests.filter(r=>r.status==="open").length} open · {requests.length} loaded</span><button className="saas-button secondary" onClick={exportRequests} disabled={!filteredRequests.length}><ArrowDownToLine size={13}/> Export CSV</button></div></div>
 <div style={{display:"grid",gridTemplateColumns:"minmax(180px,1fr) minmax(140px,190px)",gap:8,marginBottom:11}}><input aria-label="Search billing requests" placeholder="Search restaurant or request…" value={requestQuery} onChange={e=>setRequestQuery(e.target.value)} style={{height:36,border:"1px solid #eee5e8",borderRadius:8,padding:"0 10px",fontSize:10}}/><select aria-label="Filter request status" value={requestFilter} onChange={e=>setRequestFilter(e.target.value)} style={{height:36,border:"1px solid #eee5e8",borderRadius:8,padding:"0 8px",fontSize:10,background:"#fff"}}><option value="open">Open</option><option value="in_progress">In progress</option><option value="closed">Closed</option><option value="all">All statuses</option></select></div>
 {filteredRequests.length===0?<div className="saas-empty">No billing requests yet.</div>:<div style={{display:"grid",gap:10}}>{filteredRequests.map(req=><article key={req.id} style={{border:"1px solid #f0e8eb",borderRadius:11,padding:13}}><div style={{display:"flex",justifyContent:"space-between",gap:10,alignItems:"center"}}><div><strong style={{fontSize:11}}>{req.subject}</strong><div style={{fontSize:9,color:"#94878d",marginTop:3}}>{req.restaurants?.name??req.restaurant_id} · {date(req.created_at)}</div></div><span className={"saas-pill "+(req.status==="closed"?"active":req.status==="in_progress"?"trialing":"")}>{req.status}</span></div><p style={{whiteSpace:"pre-wrap",fontSize:10,color:"#6e5e65",lineHeight:1.55,margin:"10px 0"}}>{req.message}</p><label style={{display:"grid",gap:6,fontSize:9,color:"#87777e"}}>Team reply<textarea value={replyDrafts[req.id]??req.reply??""} onChange={e=>setReplyDrafts(v=>({...v,[req.id]:e.target.value}))} placeholder="Add response or payment instructions…" style={{width:"100%",minHeight:54,border:"1px solid #eee5e8",borderRadius:8,padding:9,font:"10px 'DM Sans'"}}/></label><div style={{display:"flex",gap:7,marginTop:9,flexWrap:"wrap"}}><button className="saas-button secondary" disabled={requestBusy===req.id} onClick={()=>void updateRequest(req,"open")}>Open</button><button className="saas-button secondary" disabled={requestBusy===req.id} onClick={()=>void updateRequest(req,"in_progress")}>In progress</button><button className="saas-button" disabled={requestBusy===req.id} onClick={()=>void updateRequest(req,"closed")}>{requestBusy===req.id?"Saving…":"Save & close"}</button></div></article>)}</div>}
 </section>
 <p className="saas-note" style={{marginTop:14}}>Phone notifications are unverified alerts, not payment proof or bank UTRs. Check the bank statement independently before approving. Notification alerts never activate a subscription by themselves. MRR is calculated only from active subscription records.</p>
 </div>
 {subscriptionEditor&&<div className="platform-modal-backdrop" onClick={()=>!subscriptionBusy&&setSubscriptionEditor(null)}><section className="platform-panel platform-subscription-modal" role="dialog" aria-modal="true" aria-labelledby="subscription-editor-title" onClick={e=>e.stopPropagation()}><div className="platform-panel-head"><div><span className="saas-eyebrow">TENANT SUBSCRIPTION CONTROL</span><h2 id="subscription-editor-title" style={{marginTop:5}}>{subscriptionEditor.restaurantName}</h2></div><button type="button" className="saas-button secondary" disabled={subscriptionBusy} onClick={()=>setSubscriptionEditor(null)}><X size={15}/></button></div><form className="saas-form" onSubmit={saveSubscription}><label>Subscription plan<select required value={subscriptionEditor.planId} onChange={e=>setSubscriptionEditor(v=>v?{...v,planId:e.target.value}:v)}>{plans.filter(p=>p.is_active).map(p=><option key={p.id} value={p.id}>{p.name} · {money(p.price_paise)}/{p.billing_interval}</option>)}</select></label><label>Subscription status<select value={subscriptionEditor.status} onChange={e=>setSubscriptionEditor(v=>v?{...v,status:e.target.value}:v)}><option value="active">Active</option><option value="trialing">Trial</option><option value="past_due">Past due</option><option value="paused">Paused</option><option value="cancelled">Cancelled now</option><option value="expired">Expired</option></select></label><label>Access / renewal through (IST)<input type="date" value={subscriptionEditor.periodEnd} onChange={e=>setSubscriptionEditor(v=>v?{...v,periodEnd:e.target.value}:v)}/><small className="saas-note">Required for active and trial subscriptions. Pausing or cancelling immediately blocks subscription-based workspace access.</small></label><label>Reason for this change (required)<textarea required minLength={5} maxLength={500} value={subscriptionEditor.note} onChange={e=>setSubscriptionEditor(v=>v?{...v,note:e.target.value}:v)} placeholder="e.g. Owner requested plan upgrade or temporary pause"/></label><div className="saas-form-actions"><button className="saas-button" disabled={subscriptionBusy||!plans.some(p=>p.id===subscriptionEditor.planId&&p.is_active)}>{subscriptionBusy?<><LoaderCircle size={14}/> Saving…</>:<><Check size={14}/> Apply subscription change</>}</button><button type="button" className="saas-button secondary" disabled={subscriptionBusy} onClick={()=>setSubscriptionEditor(null)}>Cancel</button></div></form></section></div>}{editor&&<div style={{position:"fixed",inset:0,zIndex:40,background:"#160c11aa",display:"grid",placeItems:"center",padding:14}}><section className="platform-panel" style={{width:"min(560px,100%)",maxHeight:"92vh",overflow:"auto",boxShadow:"0 25px 80px #0004"}}><div className="platform-panel-head"><div><span className="saas-eyebrow">PLAN CONFIGURATION</span><h2 style={{marginTop:5}}>{form.id?"Edit subscription plan":"Create subscription plan"}</h2></div><button className="saas-button secondary" onClick={()=>setEditor(false)}><X size={15}/></button></div>
  <form className="saas-form" onSubmit={savePlan}><div className="saas-form-row"><label>Plan code<input required pattern="[a-zA-Z0-9_-]{2,40}" value={form.code} readOnly={Boolean(form.id)} onChange={e=>setForm({...form,code:e.target.value})} placeholder="starter-monthly"/></label><label>Display name<input required minLength={2} value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="Starter"/></label></div>
  <label>Description<textarea value={form.description} onChange={e=>setForm({...form,description:e.target.value})} placeholder="What this plan includes"/></label>
  <div className="saas-form-row"><label>Price (INR)<input required type="number" min="0" step="1" value={form.price} onChange={e=>setForm({...form,price:e.target.value})}/></label><label>Billing interval<select value={form.interval} onChange={e=>setForm({...form,interval:e.target.value})}><option value="monthly">Monthly</option><option value="yearly">Yearly</option><option value="quarterly">Quarterly</option><option value="custom">Custom</option></select></label></div>
  <div className="saas-form-row"><label>Max tables<input type="number" min="0" value={form.maxTables} onChange={e=>setForm({...form,maxTables:e.target.value})}/></label><label>Max branches<input type="number" min="0" value={form.maxBranches} onChange={e=>setForm({...form,maxBranches:e.target.value})}/></label></div>
  <div className="saas-form-row"><label>Max employees<input type="number" min="0" value={form.maxEmployees} onChange={e=>setForm({...form,maxEmployees:e.target.value})}/></label><label>Max menu items<input type="number" min="0" value={form.maxMenuItems} onChange={e=>setForm({...form,maxMenuItems:e.target.value})}/></label></div>
  <label>Feature keys (comma separated)<input value={form.features} onChange={e=>setForm({...form,features:e.target.value})}/></label>
  <div className="platform-feature-presets"><small>Quick add features</small>{["multi_branch","staff_roles","advanced_analytics","inventory_management","table_qr","online_payments","loyalty_rewards","custom_branding","priority_support","export_reports"].map(feature=><button type="button" key={feature} onClick={()=>setForm(current=>({...current,features:[...new Set([...current.features.split(",").map(value=>value.trim()).filter(Boolean),feature])].join(", ")}))}>＋ {feature.replaceAll("_"," ")}</button>)}</div>
  <label style={{display:"flex",alignItems:"center",gap:8}}><input type="checkbox" checked={form.active} onChange={e=>setForm({...form,active:e.target.checked})} style={{width:15,height:15}}/> Show this plan publicly</label>
  <div className="saas-form-actions"><button className="saas-button" disabled={saving}>{saving?<><LoaderCircle size={14}/> Saving…</>:<><Check size={14}/> Save plan</>}</button><button type="button" className="saas-button secondary" onClick={()=>setEditor(false)}>Cancel</button></div>
  </form></section></div>}
 <PortalMobileNav />
  </main>;
}
