"use client";
import { FormEvent,useCallback,useEffect,useMemo,useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft,CheckCircle2,Clock3,CreditCard,LoaderCircle,RefreshCw,MessageCircle,ShieldCheck,Upload,Wallet } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { PortalMobileNav } from "@/components/portal-navigation";

type RazorpayCheckoutResponse={razorpay_payment_id:string;razorpay_order_id:string;razorpay_signature:string};
declare global { interface Window { Razorpay?: new(options:Record<string,unknown>)=>{open:()=>void}; } }
type Membership={restaurant_id:string;name:string;role:string;status?:string;subscription_active?:boolean};
type Plan={id:string;code:string;name:string;description:string;price_paise:number;billing_interval:string;features:string[];limits:Record<string,number>};
type Subscription={id:string;status:string;starts_at:string;current_period_end:string|null;subscription_plans:Plan|null};
type BillingSettings={whatsapp_number:string;qr_image_url:string;payment_instructions:string};
type PaymentSubmission={id:string;amount_paise:number;utr_reference:string;status:string;proof_url:string;customer_note:string;admin_note:string;created_at:string;subscription_plans:Pick<Plan,"name"|"billing_interval">|null};
type GatewayPayment={mode:"upi_qr"|"checkout";keyId:string;orderId?:string;submissionId:string;amount:number;currency:string;planName:string;description:string;qrCodeId?:string;qrImageUrl?:string;qrShortUrl?:string;closeBy?:number};
const money=(n:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(n/100);
const date=(v:string|null)=>v?new Date(v).toLocaleDateString("en-IN",{day:"2-digit",month:"long",year:"numeric"}):"—";
export default function BillingPage(){
 const router=useRouter();
 const [membership,setMembership]=useState<Membership|null>(null);const [subscription,setSubscription]=useState<Subscription|null>(null);
 const [plans,setPlans]=useState<Plan[]>([]);const [settings,setSettings]=useState<BillingSettings|null>(null);const [payments,setPayments]=useState<PaymentSubmission[]>([]);
 const [loading,setLoading]=useState(true);const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [notice,setNotice]=useState("");const [qrLoadFailed,setQrLoadFailed]=useState(false);const [paymentFilter,setPaymentFilter]=useState("all");const [paymentQuery,setPaymentQuery]=useState("");
 const [selectedPlan,setSelectedPlan]=useState<Plan|null>(null);const [gatewayBusyPlanId,setGatewayBusyPlanId]=useState("");const [gatewayPayment,setGatewayPayment]=useState<GatewayPayment|null>(null);const [gatewayChecking,setGatewayChecking]=useState(false);const [utr,setUtr]=useState("");const [proofUrl,setProofUrl]=useState("");const [proofFile,setProofFile]=useState<File|null>(null);const [customerNote,setCustomerNote]=useState("");
 const load=useCallback(async()=>{
  const s=getSupabaseBrowserClient();if(!s){router.replace("/login");return;}const {data:auth}=await s.auth.getSession();if(!auth.session){router.replace("/login");return;}setLoading(true);setError("");
  const {data:ctx,error:ctxErr}=await s.rpc("get_my_billing_context");if(ctxErr){setError(ctxErr.message);setLoading(false);return;}
  const c=(ctx??{}) as {memberships?:Membership[];is_platform_admin?:boolean};if(c.is_platform_admin&&!c.memberships?.length){router.replace("/platform");return;}
  const m=c.memberships?.[0];if(!m){router.replace("/onboarding");return;}setMembership(m);
  const [sub,plan,config,history]=await Promise.all([
   s.from("subscriptions").select("id,status,starts_at,current_period_end,subscription_plans(id,code,name,description,price_paise,billing_interval,features,limits)").eq("restaurant_id",m.restaurant_id).maybeSingle(),
   s.from("subscription_plans").select("id,code,name,description,price_paise,billing_interval,features,limits").eq("is_active",true).in("billing_interval",["monthly","yearly"]).neq("code","trial").order("price_paise"),
   s.from("platform_billing_settings").select("whatsapp_number,qr_image_url,payment_instructions").eq("id",true).maybeSingle(),
   s.from("billing_payment_submissions").select("id,amount_paise,utr_reference,status,proof_url,customer_note,admin_note,created_at,subscription_plans(name,billing_interval)").eq("restaurant_id",m.restaurant_id).order("created_at",{ascending:false}).limit(10)
  ]);
  const failure=sub.error||plan.error||config.error||history.error;if(failure){setError(failure.message);setLoading(false);return;}
  setSubscription(sub.data as unknown as Subscription|null);setPlans((plan.data??[]) as unknown as Plan[]);
  setSettings(config.data as BillingSettings|null);setPayments((history.data??[]) as unknown as PaymentSubmission[]);setLoading(false);
 },[router]);
 useEffect(()=>{void load();},[load]);
 const filteredPayments=useMemo(()=>payments.filter(p=>(paymentFilter==="all"||p.status===paymentFilter)&&(p.utr_reference+" "+(p.subscription_plans?.name??"")+" "+p.status).toLowerCase().includes(paymentQuery.trim().toLowerCase())),[payments,paymentFilter,paymentQuery]);
 function exportPaymentHistory(){
  const headers=["Plan","Billing interval","Amount INR","UTR / reference","Status","Submitted at","Admin note"];
  const cell=(value:unknown)=>{let valueText=String(value??"");const first=valueText.charAt(0);if(["=","+","-","@"].includes(first)||valueText.charCodeAt(0)===9||valueText.charCodeAt(0)===13)valueText=String.fromCharCode(39)+valueText;return '"'+valueText.replace(/"/g,'""')+'"';};
  const rows=filteredPayments.map(p=>[p.subscription_plans?.name??"Plan",p.subscription_plans?.billing_interval??"",((p.amount_paise||0)/100).toFixed(2),p.utr_reference,p.status,p.created_at,p.admin_note]);
  const csv=String.fromCharCode(65279)+[headers,...rows].map(row=>row.map(cell).join(",")).join(String.fromCharCode(13,10));
  const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8;"}));const a=document.createElement("a");a.href=url;a.download="tapmenu-my-payment-history.csv";a.click();URL.revokeObjectURL(url);
 }
 async function submitPayment(e:FormEvent){e.preventDefault();const s=getSupabaseBrowserClient();if(!s||!selectedPlan||!membership)return;setBusy(true);setError("");setNotice("");
  let uploadedProofPath="";
  if(proofFile){
   const extensions:Record<string,string>={"image/jpeg":"jpg","image/png":"png","image/webp":"webp","application/pdf":"pdf"};
   const extension=extensions[proofFile.type];
   if(!extension||proofFile.size>5*1024*1024){setBusy(false);setError("Upload a JPG, PNG, WebP or PDF file up to 5 MB.");return;}
   uploadedProofPath=membership.restaurant_id+"/proofs/"+crypto.randomUUID()+"."+extension;
   const {error:uploadError}=await s.storage.from("tapmenu-payment-proofs").upload(uploadedProofPath,proofFile,{contentType:proofFile.type,upsert:false});
   if(uploadError){setBusy(false);setError(uploadError.message);return;}
  }
  const {error:e2}=await s.rpc("create_billing_payment_submission",{p_plan_id:selectedPlan.id,p_utr_reference:utr.trim(),p_proof_url:uploadedProofPath||proofUrl.trim(),p_customer_note:customerNote.trim()});
  setBusy(false);if(e2){if(uploadedProofPath)await s.storage.from("tapmenu-payment-proofs").remove([uploadedProofPath]);setError(e2.message);return;}setNotice("Payment details submitted. Your subscription will activate only after TapMenu verifies your payment.");setSelectedPlan(null);setUtr("");setProofUrl("");setProofFile(null);setCustomerNote("");await load();
 }
 async function loadRazorpayCheckout(){
  return await new Promise<boolean>(resolve=>{
   if(window.Razorpay){resolve(true);return;}
   const existing=document.querySelector<HTMLScriptElement>('script[data-tapmenu-razorpay="true"]');
   if(existing){existing.addEventListener("load",()=>resolve(Boolean(window.Razorpay)),{once:true});existing.addEventListener("error",()=>resolve(false),{once:true});return;}
   const script=document.createElement("script");script.src="https://checkout.razorpay.com/v1/checkout.js";script.async=true;script.dataset.tapmenuRazorpay="true";
   script.onload=()=>resolve(Boolean(window.Razorpay));script.onerror=()=>resolve(false);document.body.appendChild(script);
  });
 }
 async function startOnlinePayment(plan:Plan){
  const s=getSupabaseBrowserClient();if(!s||!membership)return;
  setGatewayBusyPlanId(plan.id);setError("");setNotice("");setGatewayPayment(null);
  const {data:created,error:createError}=await s.functions.invoke("tapmenu-payment-gateway",{body:{action:"create-payment",planId:plan.id}});
  setGatewayBusyPlanId("");
  if(createError||!created?.ok){setError(created?.error??createError?.message??"Could not start secure online payment.");return;}
  setGatewayPayment(created as GatewayPayment);
 }
 async function openGatewayCheckout(){
  const current=gatewayPayment;const s=getSupabaseBrowserClient();
  if(!current||current.mode!=="checkout"||!current.orderId||!s)return;
  if(!await loadRazorpayCheckout()||!window.Razorpay){setError("Secure checkout could not load. Please try again.");return;}
  const checkout=new window.Razorpay({
   key:current.keyId,amount:current.amount,currency:current.currency,order_id:current.orderId,
   name:"TapMenu",description:current.description,theme:{color:"#a62d49"},
   modal:{ondismiss:()=>void 0},
   handler:async(response:RazorpayCheckoutResponse)=>{
    if(response.razorpay_order_id!==current.orderId){setError("The returned payment order did not match this checkout.");return;}
    const {data:verified,error:verifyError}=await s.functions.invoke("tapmenu-payment-gateway",{body:{
     action:"verify-payment",submissionId:current.submissionId,orderId:response.razorpay_order_id,
     paymentId:response.razorpay_payment_id,signature:response.razorpay_signature
    }});
    if(verifyError||!verified?.ok){setError(verified?.error??verifyError?.message??"Payment is not yet confirmed. Tap Check payment status.");return;}
    setGatewayPayment(null);setNotice("Payment verified successfully. Your subscription is now active.");await load();
   }
  });
  checkout.open();
 }
 const checkGatewayPayment=useCallback(async(silent=false)=>{
  const current=gatewayPayment;const s=getSupabaseBrowserClient();
  if(!current||!s||gatewayChecking)return;
  setGatewayChecking(true);
  const {data:result,error:checkError}=await s.functions.invoke("tapmenu-payment-gateway",{body:{
   action:"check-payment",submissionId:current.submissionId,
   ...(current.qrCodeId?{qrCodeId:current.qrCodeId}:{}),
   ...(current.orderId?{orderId:current.orderId}:{})
  }});
  setGatewayChecking(false);
  if(checkError||!result?.ok){if(!silent)setError(result?.error??checkError?.message??"Could not confirm payment status.");return;}
  if(result.status==="approved"){
   setGatewayPayment(null);setNotice("Payment verified successfully. Your subscription is now active.");await load();return;
  }
  if(result.status==="rejected"||result.status==="expired"){
   setGatewayPayment(null);setError(result.status==="expired"?"This dynamic QR has expired. Start a fresh payment to generate a new fixed-amount QR.":"This payment attempt was closed without activation. Please start a new payment.");await load();return;
  }
  if(!silent)setNotice("Payment is not confirmed yet. Keep this screen open; TapMenu will activate the plan after the provider confirms capture.");
 },[gatewayPayment,gatewayChecking,load]);
 useEffect(()=>{
  if(!gatewayPayment)return;
  const timer=window.setInterval(()=>void checkGatewayPayment(true),8000);
  return ()=>window.clearInterval(timer);
 },[gatewayPayment,checkGatewayPayment]);
 const currentPeriodActive=Boolean(subscription&&(subscription.status==="active"||subscription.status==="trialing")&&(!subscription.current_period_end||new Date(subscription.current_period_end)>new Date()));
 const recentPending=payments.filter(p=>p.status==="pending");
 const gatewayPending=recentPending.filter(p=>p.customer_note?.startsWith("[TAPMENU_RAZORPAY]"));
 const manualPending=recentPending.filter(p=>!p.customer_note?.startsWith("[TAPMENU_RAZORPAY]"));
 const recentApproved=payments.filter(p=>p.status==="approved");
 const recentRejected=payments.filter(p=>p.status==="rejected");
 const pendingAmount=recentPending.reduce((sum,p)=>sum+(p.amount_paise||0),0);
 const daysRemaining=subscription?.current_period_end?Math.ceil((new Date(subscription.current_period_end).getTime()-Date.now())/86400000):null;
 const graceEndsAt=subscription?.current_period_end?new Date(new Date(subscription.current_period_end).getTime()+3*86400000):null;
 const graceDaysRemaining=graceEndsAt?Math.max(0,Math.ceil((graceEndsAt.getTime()-Date.now())/86400000)):null;
 const isGracePeriod=Boolean(subscription&&!currentPeriodActive&&graceEndsAt&&graceEndsAt.getTime()>Date.now()&&(subscription.status==="active"||subscription.status==="trialing"));
 const isReadOnly=Boolean(subscription&&graceEndsAt&&graceEndsAt.getTime()<=Date.now());
 const isActive=currentPeriodActive||isGracePeriod;
 const subscriptionLabel=isReadOnly?"Read-only":isGracePeriod?"Grace period":currentPeriodActive?"Active":subscription?.status??"No subscription";

 const whatsapp=settings?.whatsapp_number?.replace(/[^0-9]/g,"")??"";
 if(loading)return <main className="auth-loading"><div className="auth-loading-mark">t.</div><span>Loading subscription…</span></main>;
 return <main className="saas-page"><header className="saas-topbar"><button onClick={()=>router.push("/")} style={{background:"transparent",border:0,color:"#f2e6e9",display:"flex",alignItems:"center",gap:8,fontSize:11}}><ArrowLeft size={15}/> Workspace</button><div className="saas-brand">tapmenu<span className="period">.</span></div><button onClick={()=>void load()} style={{background:"transparent",border:0,color:"#f2e6e9"}}><RefreshCw size={15}/></button></header>
 <div className="saas-wrap"><div className="saas-eyebrow">ACCOUNT / SUBSCRIPTION & BILLING</div><h1 className="saas-title">Your plan, <span style={{color:"#a62d49"}}>your pace.</span></h1><p className="saas-subtitle">Manage your TapMenu subscription for {membership?.name}.</p>
 {error&&<div className="saas-alert error">{error}</div>}{notice&&<div className="saas-alert success">{notice}</div>}{membership?.status==="suspended"&&<div className="saas-alert error" style={{marginTop:12}}>This restaurant workspace is suspended by TapMenu. New orders are blocked. Contact TapMenu support to resolve the account and request restoration. Your billing history remains available.</div>}
 <section className="platform-panel" style={{marginTop:22}}><div className="platform-panel-head"><div><h2><CreditCard size={16} style={{verticalAlign:"-3px",marginRight:7}}/>Current subscription</h2><p>Your active billing period and service status</p></div><span className={"saas-pill "+(isActive?"active":"expired")}>{subscriptionLabel}</span></div>
 {subscription?<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:14}}><div><span className="saas-eyebrow">CURRENT PLAN</span><div style={{font:"800 22px Manrope",marginTop:7}}>{subscription.subscription_plans?.name??"TapMenu plan"}</div><small style={{color:"#9a8c92",fontSize:10}}>{subscription.subscription_plans?.billing_interval??"—"} · {money(subscription.subscription_plans?.price_paise??0)}</small></div><div><span className="saas-eyebrow">STARTED ON</span><div style={{font:"700 15px Manrope",marginTop:10}}>{date(subscription.starts_at)}</div></div><div><span className="saas-eyebrow">CURRENT PERIOD ENDS</span><div style={{font:"700 15px Manrope",marginTop:10}}>{date(subscription.current_period_end)}</div></div></div>:<p className="saas-note">No subscription is linked to this workspace yet.</p>}
 {isGracePeriod&&<div className="saas-alert" role="status" style={{marginTop:15,border:"1px solid #ead9b6",background:"#fffaf0",color:"#8a6425"}}><Clock3 size={14} style={{verticalAlign:"-3px",marginRight:6}}/>Your plan has ended. You have {graceDaysRemaining} day(s) left in the 3-day grace period. Renew now to keep your workspace fully operational.</div>}
 {isReadOnly&&<div className="saas-alert error" role="alert" style={{marginTop:15}}>Your 3-day grace period has ended. Your workspace is now read-only. Existing data and billing remain available; operational changes are blocked until renewal is approved.</div>}
 {!isActive&&!isReadOnly&&<div className="saas-alert error" style={{marginTop:15}}>Your subscription is inactive. Choose a plan and submit payment confirmation to restore access.</div>}
 {subscription?.status==="trialing"&&currentPeriodActive&&<div className="saas-alert success" style={{marginTop:15}}><Clock3 size={14} style={{verticalAlign:"-3px",marginRight:6}}/>Your 3-day evaluation period has {daysRemaining===null?"time remaining":Math.max(0,daysRemaining)+" day(s) remaining"}. Choose a paid plan before it ends.</div>}
 </section>
 <section aria-label="Billing overview" style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",gap:10,marginTop:14}}>
  <article className="platform-panel" style={{padding:15}}><span className="saas-eyebrow">PLAN VALIDITY</span><div style={{font:"800 20px Manrope",marginTop:8}}>{daysRemaining===null?"—":isReadOnly?"Read-only":isGracePeriod?graceDaysRemaining+" grace day(s)":daysRemaining<0?"Expired":daysRemaining+" days"}</div><small style={{color:"#95898e",fontSize:10}}>{isReadOnly?"Renewal approval required":isGracePeriod?"Grace period ends "+date(graceEndsAt?.toISOString()??null):subscription?.current_period_end?"Until "+date(subscription.current_period_end):"No end date set"}</small></article>
  <article className="platform-panel" style={{padding:15}}><span className="saas-eyebrow">PENDING REVIEW</span><div style={{font:"800 20px Manrope",marginTop:8}}>{recentPending.length}</div><small style={{color:"#95898e",fontSize:10}}>{money(pendingAmount)} awaiting verification</small></article>
  <article className="platform-panel" style={{padding:15}}><span className="saas-eyebrow">APPROVED · RECENT 10</span><div style={{font:"800 20px Manrope",marginTop:8}}>{recentApproved.length}</div><small style={{color:"#95898e",fontSize:10}}>Verified submissions</small></article>
  <article className="platform-panel" style={{padding:15}}><span className="saas-eyebrow">NEEDS ATTENTION</span><div style={{font:"800 20px Manrope",marginTop:8}}>{recentRejected.length}</div><small style={{color:"#95898e",fontSize:10}}>Rejected in recent submissions</small></article>
 </section>
 {gatewayPending.length>0&&<div className="saas-alert" style={{marginTop:12,border:"1px solid #ead9b6",background:"#fffaf0",color:"#8a6425"}}><Clock3 size={14} style={{verticalAlign:"-3px",marginRight:6}}/>{gatewayPending.length} online payment(s) are awaiting Razorpay capture confirmation. TapMenu checks them automatically; your plan changes only after verified capture.</div>}
 {manualPending.length>0&&<div className="saas-alert" style={{marginTop:12,border:"1px solid #ead9b6",background:"#fffaf0",color:"#8a6425"}}><Clock3 size={14} style={{verticalAlign:"-3px",marginRight:6}}/>{manualPending.length} manual payment submission(s) are awaiting Super Admin verification. Your current plan remains unchanged until approval.</div>}
 <section className="platform-panel" style={{marginTop:16}}><div className="platform-panel-head"><div><h2><Wallet size={16} style={{verticalAlign:"-3px",marginRight:7}}/>Manual UPI / QR fallback</h2><p>Use this only if online checkout is unavailable; manual payments still need review</p></div><span className="saas-pill">Manual verification</span></div>
 <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:20,alignItems:"center"}}>
  <div style={{background:"#fbf8f7",border:"1px dashed #e7dce0",borderRadius:13,minHeight:180,display:"grid",placeItems:"center",padding:12}}>{settings?.qr_image_url&&!qrLoadFailed?<img src={settings.qr_image_url} alt="TapMenu payment QR code" onLoad={()=>setQrLoadFailed(false)} onError={()=>setQrLoadFailed(true)} style={{width:"100%",maxWidth:230,aspectRatio:"1",objectFit:"contain",borderRadius:8}}/>:<div style={{textAlign:"center",color:qrLoadFailed?"#a62d49":"#998b91",fontSize:10}}><CreditCard size={28}/><p>{qrLoadFailed?"Payment QR could not be loaded. Please contact TapMenu support.":"Payment QR will appear here once configured by TapMenu."}</p></div>}</div>
  <div><p style={{fontSize:11,color:"#6f6066",lineHeight:1.7,whiteSpace:"pre-wrap"}}>{settings?.payment_instructions||"Choose a plan below, pay using the QR code and submit your UTR/reference number."}</p>{settings?.whatsapp_number&&<a className="saas-button" href={whatsapp?"https://wa.me/"+whatsapp+"?text="+encodeURIComponent("Hello TapMenu team, I need help with my subscription payment for "+(membership?.name??"my restaurant")+"."):undefined} target="_blank" rel="noreferrer" style={{display:"inline-flex",alignItems:"center",gap:7,textDecoration:"none",marginTop:7}}><MessageCircle size={14}/> Contact us on WhatsApp</a>}</div>
 </div></section>
 <section className="platform-panel" style={{marginTop:16,border:"1px solid #ead9b6",background:"#fffdf8"}}>
  <div className="platform-panel-head"><div><h2>Android payment notification companion</h2><p>Optional phone alerts from UPI apps, banks and SMS notifications</p></div><span className="saas-pill trialing">Beta</span></div>
  <p className="saas-note">The companion app can submit a matching incoming-credit notification as a pending alert. It does not read your SMS inbox, upload notification text, verify the bank transaction or activate your subscription. Super Admin must check the bank statement and approve it.</p>
  <a className="saas-button secondary" href="https://github.com/techstudio-88/Resturent/blob/feat/payment-notification-companion/android/payment-companion/README.md" target="_blank" rel="noreferrer" style={{display:"inline-flex",alignItems:"center",textDecoration:"none",marginTop:8}}>Android setup guide</a>
 </section>
 {subscription?.subscription_plans&&<section className="platform-panel" style={{marginTop:16}}><div className="platform-panel-head"><div><h2>What your plan includes</h2><p>Features and capacity configured for this subscription</p></div><span className="saas-pill">{subscription.subscription_plans.name}</span></div><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:10}}>{Object.entries(subscription.subscription_plans.limits??{}).map(([key,value])=><div key={key} style={{padding:13,border:"1px solid #eee5e8",borderRadius:10,background:"#fff"}}><span className="saas-eyebrow">{key.replace(/([A-Z])/g," $1").replaceAll("_"," ")}</span><div style={{font:"800 20px Manrope",marginTop:6}}>{String(value)}</div><small style={{color:"#95898e",fontSize:10}}>Plan limit</small></div>)}</div><div style={{display:"flex",flexWrap:"wrap",gap:8,marginTop:13}}>{(subscription.subscription_plans.features??[]).map(feature=><span key={feature} className="saas-pill active">{feature.replaceAll("_"," ")}</span>)}</div></section>}
 <div style={{display:"flex",justifyContent:"space-between",alignItems:"end",marginTop:28,gap:12}}><div><div className="saas-eyebrow">UPGRADE YOUR WORKSPACE</div><h2 style={{font:"800 21px Manrope",margin:"7px 0 0"}}>Choose a subscription</h2></div></div>
 <div className="pricing-grid">{plans.map(p=><article className="pricing-card" key={p.id}><span className="saas-eyebrow">{p.billing_interval.toUpperCase()}</span><h3>{p.name}</h3><p className="saas-subtitle">{p.description}</p><div className="pricing-price">{money(p.price_paise)}<small> / {p.billing_interval}</small></div><ul className="pricing-features">{(p.features??[]).map(f=><li key={f}><CheckCircle2 size={13} color="#28714c"/>{f.replaceAll("_"," ")}</li>)}<li><CheckCircle2 size={13} color="#28714c"/>{p.limits.maxTables??"Flexible"} tables</li><li><CheckCircle2 size={13} color="#28714c"/>{p.limits.maxBranches??"Flexible"} branches</li></ul><div style={{display:"grid",gap:7}}><button className="saas-button" disabled={membership?.role!=="owner"||Boolean(gatewayBusyPlanId)||Boolean(gatewayPayment)} onClick={()=>void startOnlinePayment(p)}>{gatewayBusyPlanId===p.id?<><LoaderCircle size={14}/> Creating secure payment…</>:<>Pay online · UPI / Dynamic QR <ShieldCheck size={13}/></>}</button><button className="saas-button secondary" disabled={!["owner","manager"].includes(membership?.role??"")} onClick={()=>setSelectedPlan(p)}>Manual UPI / QR <Wallet size={13}/></button></div></article>)}</div>
 <section className="platform-panel" style={{marginTop:18}}><div className="platform-panel-head"><div><h2>Payment history</h2><p>Track your submitted UTRs and verification status</p></div><div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}><span className="saas-pill">{payments.length} submissions</span><button className="saas-button secondary" onClick={exportPaymentHistory} disabled={!filteredPayments.length}><Upload size={13}/> Export CSV</button></div></div>
 {payments.length===0?<div className="saas-empty">No payment confirmations submitted yet.</div>:<><div style={{display:"grid",gridTemplateColumns:"minmax(160px,1fr) minmax(130px,190px)",gap:9,marginBottom:12}}><input aria-label="Search payment history" placeholder="Search plan or UTR…" value={paymentQuery} onChange={e=>setPaymentQuery(e.target.value)} style={{height:35,border:"1px solid #eee5e8",borderRadius:8,padding:"0 10px",fontSize:10}}/><select aria-label="Filter payment history" value={paymentFilter} onChange={e=>setPaymentFilter(e.target.value)} style={{height:35,border:"1px solid #eee5e8",borderRadius:8,padding:"0 10px",fontSize:10,background:"#fff"}}><option value="all">All statuses</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></div>{filteredPayments.length===0?<div className="saas-empty">No payment records match this filter.</div>:<div className="platform-table-wrap"><table className="platform-table"><thead><tr><th>PLAN</th><th>AMOUNT</th><th>UTR / REFERENCE</th><th>STATUS</th><th>DATE</th></tr></thead><tbody>{filteredPayments.map(p=><tr key={p.id}><td><strong>{p.subscription_plans?.name??"Plan"}</strong><small>{p.subscription_plans?.billing_interval??""}</small></td><td>{money(p.amount_paise)}</td><td>{p.customer_note?.startsWith("[TAPMENU_NOTIFICATION_ALERT]")?"Phone alert · "+p.utr_reference:p.customer_note?.startsWith("[TAPMENU_RAZORPAY]")?"Razorpay · "+p.utr_reference:p.utr_reference}</td><td><span className={"saas-pill "+(p.status==="approved"?"active":p.status==="rejected"?"expired":"trialing")}>{p.customer_note?.startsWith("[TAPMENU_NOTIFICATION_ALERT]")&&p.status==="pending"?"Wants to Be Verified":p.customer_note?.startsWith("[TAPMENU_RAZORPAY]")&&p.status==="pending"?"Gateway verification":p.status}</span>{p.admin_note&&<small>{p.admin_note}</small>}</td><td>{date(p.created_at)}</td></tr>)}</tbody></table></div>}</>}
 </section>
 <p className="saas-note" style={{marginTop:18}}>Online gateway payments activate only after Razorpay confirms a captured payment to TapMenu servers. Manual QR / UPI submissions still require Super Admin verification. Never share OTPs or UPI PINs.</p>
 </div>
 {gatewayPayment&&<div style={{position:"fixed",inset:0,zIndex:70,background:"#160c11cc",display:"grid",placeItems:"center",padding:14}}><section className="platform-panel" role="dialog" aria-modal="true" aria-labelledby="gateway-payment-title" style={{width:"min(460px,100%)",maxHeight:"92vh",overflow:"auto",boxShadow:"0 25px 80px #0006"}}><div className="platform-panel-head"><div><span className="saas-eyebrow">SECURE RAZORPAY PAYMENT</span><h2 id="gateway-payment-title" style={{marginTop:5}}>{gatewayPayment.planName}</h2><p>Fixed amount · {gatewayPayment.currency}</p></div><button className="saas-button secondary" onClick={()=>setGatewayPayment(null)}>Close</button></div><div style={{textAlign:"center",padding:"14px 8px"}}><div style={{font:"800 30px Manrope",color:"#32151e"}}>{money(gatewayPayment.amount)}</div><p className="saas-note" style={{marginTop:5}}>This amount is fixed by the selected TapMenu plan and cannot be edited in checkout.</p></div>{gatewayPayment.mode==="upi_qr"?<><div style={{display:"grid",placeItems:"center",padding:14,background:"#fffaf7",border:"1px solid #eee5e8",borderRadius:13}}>{gatewayPayment.qrImageUrl?<img src={gatewayPayment.qrImageUrl} alt={"Fixed amount UPI QR for "+gatewayPayment.planName} referrerPolicy="no-referrer" style={{width:"min(260px,100%)",aspectRatio:"1",objectFit:"contain"}}/>:<p className="saas-note">Open the secure Razorpay payment link below to view this QR.</p>}<strong style={{fontSize:12,color:"#32151e",marginTop:8}}>Scan using a supported UPI app</strong><p className="saas-note" style={{marginTop:5}}>PhonePe, Google Pay, Paytm and other UPI apps can scan the fixed-amount QR when supported by the device. The amount cannot be edited.</p></div>{gatewayPayment.qrShortUrl&&<a href={gatewayPayment.qrShortUrl} target="_blank" rel="noreferrer" className="saas-button secondary" style={{display:"inline-flex",justifyContent:"center",textDecoration:"none",width:"100%",marginTop:10}}>Open secure payment page</a>}{gatewayPayment.closeBy&&<p className="saas-note" style={{textAlign:"center",marginTop:9}}>QR expires at {new Date(gatewayPayment.closeBy*1000).toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"})}. If it expires, start a fresh payment.</p>}</>:<div className="saas-alert" style={{marginTop:8}}>A dynamic QR is not enabled for this merchant account. Continue with secure Razorpay Checkout; available UPI apps depend on the device and merchant account.</div>}{gatewayPayment.mode==="checkout"&&<button className="saas-button" style={{width:"100%",justifyContent:"center",marginTop:10}} onClick={()=>void openGatewayCheckout()}><Wallet size={15}/> Continue to UPI / PhonePe / Paytm checkout</button>}<button className="saas-button secondary" style={{width:"100%",justifyContent:"center",marginTop:9}} disabled={gatewayChecking} onClick={()=>void checkGatewayPayment(false)}>{gatewayChecking?<><LoaderCircle size={14}/> Checking…</>:<>Check payment status <RefreshCw size={13}/></>}</button><p className="saas-note" style={{textAlign:"center",marginTop:10}}>TapMenu checks payment directly with Razorpay. The subscription activates only after a captured payment is confirmed by the server. Never share your UPI PIN or OTP.</p></section></div>}
 {selectedPlan&&<div style={{position:"fixed",inset:0,zIndex:50,background:"#160c11bb",display:"grid",placeItems:"center",padding:14}}><section className="platform-panel" style={{width:"min(500px,100%)",maxHeight:"92vh",overflow:"auto",boxShadow:"0 25px 80px #0004"}}><div className="platform-panel-head"><div><span className="saas-eyebrow">MANUAL PAYMENT CONFIRMATION</span><h2 style={{marginTop:5}}>{selectedPlan.name} · {money(selectedPlan.price_paise)}</h2></div><button className="saas-button secondary" onClick={()=>setSelectedPlan(null)}>Close</button></div>
 <form className="saas-form" onSubmit={submitPayment}><div style={{display:"grid",gridTemplateColumns:"minmax(0,180px) 1fr",gap:14,alignItems:"center",padding:12,border:"1px solid #eee5e8",borderRadius:12,background:"#fffaf7"}}><div style={{minHeight:150,display:"grid",placeItems:"center",background:"#fff",border:"1px dashed #e7dce0",borderRadius:10,padding:8}}>{settings?.qr_image_url&&!qrLoadFailed?<img src={settings.qr_image_url} alt="TapMenu subscription payment QR code" referrerPolicy="no-referrer" onLoad={()=>setQrLoadFailed(false)} onError={()=>setQrLoadFailed(true)} style={{width:"100%",maxWidth:160,aspectRatio:"1",objectFit:"contain"}}/>:<div style={{fontSize:10,color:qrLoadFailed?"#a62d49":"#927c7b",textAlign:"center"}}><CreditCard size={24}/><p>{qrLoadFailed?"The payment QR image could not be loaded. Please contact TapMenu support.":"Payment QR has not been configured yet. Contact TapMenu support."}</p></div>}</div><div><strong style={{fontSize:12,color:"#32151e"}}>Scan to pay TapMenu</strong><p className="saas-note" style={{marginTop:6,whiteSpace:"pre-wrap"}}>{settings?.payment_instructions||"Scan the QR, pay and submit your UTR/reference number."}</p></div></div><p className="saas-note">After paying manually, enter the transaction reference from your UPI/bank app. This manual submission does not activate the plan automatically.</p><label>UTR / transaction reference<input required minLength={6} maxLength={40} pattern="[A-Za-z0-9-]+" value={utr} onChange={e=>setUtr(e.target.value)} placeholder="Enter UTR / reference number"/></label><label>Payment screenshot / receipt (optional)<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e=>setProofFile(e.target.files?.[0]??null)}/><small style={{color:"#9a8c92",fontSize:9}}>JPG, PNG, WebP or PDF · up to 5 MB {proofFile?`· ${proofFile.name}`:""}</small></label><label>Or paste a secure proof link (optional)<input type="url" value={proofUrl} onChange={e=>setProofUrl(e.target.value)} placeholder="https://…"/></label><label>Note (optional)<textarea value={customerNote} onChange={e=>setCustomerNote(e.target.value)} placeholder="Any additional payment details"/></label><div className="saas-form-actions"><button className="saas-button" disabled={busy}>{busy?<><LoaderCircle size={14}/> Submitting…</>:<>Submit for verification <Upload size={13}/></>}</button><button type="button" className="saas-button secondary" onClick={()=>setSelectedPlan(null)}>Cancel</button></div></form></section></div>}
 <PortalMobileNav />
  </main>;
}
