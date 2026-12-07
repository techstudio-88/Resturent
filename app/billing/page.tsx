"use client";
import { useCallback,useEffect,useMemo,useRef,useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft,CheckCircle2,Clock3,CreditCard,LoaderCircle,RefreshCw,MessageCircle,ShieldCheck,Upload,Wallet } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { PortalMobileNav } from "@/components/portal-navigation";
import { QRCodeSVG } from "qrcode.react";
type Membership={restaurant_id:string;name:string;role:string;status?:string;subscription_active?:boolean};
type Plan={id:string;code:string;name:string;description:string;price_paise:number;billing_interval:string;features:string[];limits:Record<string,number>};
type Subscription={id:string;status:string;starts_at:string;current_period_end:string|null;subscription_plans:Plan|null};
type BillingSettings={whatsapp_number:string;qr_image_url:string;payment_instructions:string;upi_id:string};
type PaymentSubmission={id:string;plan_id:string;amount_paise:number;utr_reference:string;status:string;proof_url:string;customer_note:string;admin_note:string;created_at:string;subscription_plans:Pick<Plan,"name"|"billing_interval">|null};
const money=(n:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(n/100);
const date=(v:string|null)=>v?new Date(v).toLocaleDateString("en-IN",{day:"2-digit",month:"long",year:"numeric"}):"—";
export default function BillingPage(){
 const router=useRouter();
 const [membership,setMembership]=useState<Membership|null>(null);const [subscription,setSubscription]=useState<Subscription|null>(null);
 const [plans,setPlans]=useState<Plan[]>([]);const [settings,setSettings]=useState<BillingSettings|null>(null);const [payments,setPayments]=useState<PaymentSubmission[]>([]);
 const [loading,setLoading]=useState(true);const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [notice,setNotice]=useState("");const [qrLoadFailed,setQrLoadFailed]=useState(false);const [paymentFilter,setPaymentFilter]=useState("all");const [paymentQuery,setPaymentQuery]=useState("");
 const [selectedPlan,setSelectedPlan]=useState<Plan|null>(null);const [activationCelebration,setActivationCelebration]=useState(false);const previousPaymentStatuses=useRef<Record<string,string>|null>(null);const [paymentRef,setPaymentRef]=useState("");const [paymentRequestId,setPaymentRequestId]=useState("");const [paymentStartedAt,setPaymentStartedAt]=useState("");
 const load=useCallback(async()=>{
  const s=getSupabaseBrowserClient();if(!s){router.replace("/login");return;}const {data:auth}=await s.auth.getSession();if(!auth.session){router.replace("/login");return;}setLoading(true);setError("");
  const {data:ctx,error:ctxErr}=await s.rpc("get_my_billing_context");if(ctxErr){setError(ctxErr.message);setLoading(false);return;}
  const c=(ctx??{}) as {memberships?:Membership[];is_platform_admin?:boolean};if(c.is_platform_admin&&!c.memberships?.length){router.replace("/platform");return;}
  const m=c.memberships?.[0];if(!m){router.replace("/onboarding");return;}setMembership(m);
  const [sub,plan,config,history]=await Promise.all([
   s.from("subscriptions").select("id,status,starts_at,current_period_end,subscription_plans(id,code,name,description,price_paise,billing_interval,features,limits)").eq("restaurant_id",m.restaurant_id).maybeSingle(),
   s.from("subscription_plans").select("id,code,name,description,price_paise,billing_interval,features,limits").eq("is_active",true).in("billing_interval",["monthly","yearly"]).neq("code","trial").order("price_paise"),
   s.from("platform_billing_settings").select("whatsapp_number,qr_image_url,payment_instructions,upi_id").eq("id",true).maybeSingle(),
   s.from("billing_payment_submissions").select("id,plan_id,amount_paise,utr_reference,status,proof_url,customer_note,admin_note,created_at,subscription_plans(name,billing_interval)").eq("restaurant_id",m.restaurant_id).order("created_at",{ascending:false}).limit(10)
  ]);
  const failure=sub.error||plan.error||config.error||history.error;if(failure){setError(failure.message);setLoading(false);return;}
  const nextPayments=(history.data??[]) as unknown as PaymentSubmission[];const previousStatuses=previousPaymentStatuses.current;if(previousStatuses&&sub.data?.status==="active"&&nextPayments.some(payment=>previousStatuses[payment.id]==="pending"&&payment.status==="approved"))setActivationCelebration(true);previousPaymentStatuses.current=Object.fromEntries(nextPayments.map(payment=>[payment.id,payment.status]));
  setSubscription(sub.data as unknown as Subscription|null);setPlans((plan.data??[]) as unknown as Plan[]);
  setSettings(config.data as BillingSettings|null);setPayments((history.data??[]) as unknown as PaymentSubmission[]);setLoading(false);
 },[router]);
 useEffect(()=>{void load();},[load]);
 const openPlanPayment=async(plan:Plan)=>{const client=getSupabaseBrowserClient();if(!client||!membership||busy)return;const reference="REQ-"+crypto.randomUUID().replaceAll("-","").slice(0,24).toUpperCase();setPaymentStartedAt(new Date().toISOString());setBusy(true);setError("");setNotice("");const {data,error:requestError}=await client.rpc("create_billing_payment_submission",{p_plan_id:plan.id,p_utr_reference:reference,p_proof_url:"",p_customer_note:"[TAPMENU_UPI_INTENT_REQUEST] Plan-specific UPI Intent request. Awaiting independent bank verification. Phone alerts are review signals only."});setBusy(false);if(requestError||!data){setError(requestError?.message??"Could not create the payment request. Please try again.");return;}setPaymentRef(reference);setPaymentRequestId(String(data));setSelectedPlan(plan);await load();};
 const upiUri=useMemo(()=>{if(!selectedPlan||!settings?.upi_id)return "";const params=new URLSearchParams({pa:settings.upi_id,pn:"TapMenu",am:(selectedPlan.price_paise/100).toFixed(2),cu:"INR",tn:"TapMenu "+selectedPlan.name+" - "+(membership?.name??"Restaurant")+" - "+paymentRef,tr:paymentRef});return "upi://pay?"+params.toString();},[selectedPlan,settings?.upi_id,membership?.name,paymentRef]);
 useEffect(()=>{
  if(!paymentRequestId||!membership||!paymentStartedAt)return;
  let active=true;
  const check=async()=>{
   if(Date.now()-new Date(paymentStartedAt).getTime()>30*60*1000){setPaymentRequestId("");return;}
   const client=getSupabaseBrowserClient();if(!client)return;
   const {data,error:checkError}=await client.from("billing_payment_submissions").select("id,status")
    .eq("id",paymentRequestId).eq("restaurant_id",membership.restaurant_id).maybeSingle();
   if(!active||checkError||!data)return;
   if(data.status!=="pending"){
    setPaymentRequestId("");
    await load();
    setNotice(data.status==="approved"?"🎉 Your payment has been verified and your subscription is active.":"This payment request was rejected by Super Admin. Your previous subscription, if any, has been restored.");
    return;
   }
  };
  const timer=window.setInterval(()=>void check(),4500);void check();
  return()=>{active=false;window.clearInterval(timer);};
 },[paymentRequestId,paymentStartedAt,membership?.restaurant_id,load]);

 const filteredPayments=useMemo(()=>payments.filter(p=>(paymentFilter==="all"||p.status===paymentFilter)&&(p.utr_reference+" "+(p.subscription_plans?.name??"")+" "+p.status).toLowerCase().includes(paymentQuery.trim().toLowerCase())),[payments,paymentFilter,paymentQuery]);
 function exportPaymentHistory(){
  const headers=["Plan","Billing interval","Amount INR","UTR / reference","Status","Submitted at","Admin note"];
  const cell=(value:unknown)=>{let valueText=String(value??"");const first=valueText.charAt(0);if(["=","+","-","@"].includes(first)||valueText.charCodeAt(0)===9||valueText.charCodeAt(0)===13)valueText=String.fromCharCode(39)+valueText;return '"'+valueText.replace(/"/g,'""')+'"';};
  const rows=filteredPayments.map(p=>[p.subscription_plans?.name??"Plan",p.subscription_plans?.billing_interval??"",((p.amount_paise||0)/100).toFixed(2),p.utr_reference,p.status,p.created_at,p.admin_note]);
  const csv=String.fromCharCode(65279)+[headers,...rows].map(row=>row.map(cell).join(",")).join(String.fromCharCode(13,10));
  const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8;"}));const a=document.createElement("a");a.href=url;a.download="tapmenu-my-payment-history.csv";a.click();URL.revokeObjectURL(url);
 }
 const currentPeriodActive=Boolean(subscription&&(subscription.status==="active"||subscription.status==="trialing")&&(!subscription.current_period_end||new Date(subscription.current_period_end)>new Date()));
 const recentPending=payments.filter(p=>p.status==="pending");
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
  <article className="platform-panel" style={{padding:15}}><span className="saas-eyebrow">OPEN PAYMENT REQUESTS</span><div style={{font:"800 20px Manrope",marginTop:8}}>{recentPending.length}</div><small style={{color:"#95898e",fontSize:10}}>{money(pendingAmount)} request value · not yet verified</small></article>
  <article className="platform-panel" style={{padding:15}}><span className="saas-eyebrow">APPROVED · RECENT 10</span><div style={{font:"800 20px Manrope",marginTop:8}}>{recentApproved.length}</div><small style={{color:"#95898e",fontSize:10}}>Verified submissions</small></article>
  <article className="platform-panel" style={{padding:15}}><span className="saas-eyebrow">NEEDS ATTENTION</span><div style={{font:"800 20px Manrope",marginTop:8}}>{recentRejected.length}</div><small style={{color:"#95898e",fontSize:10}}>Rejected in recent submissions</small></article>
 </section>
 {recentPending.length>0&&<div className="saas-alert" style={{marginTop:12,border:"1px solid #ead9b6",background:"#fffaf0",color:"#8a6425"}}><Clock3 size={14} style={{verticalAlign:"-3px",marginRight:6}}/>{recentPending.length} payment submission(s) are awaiting manual verification. Phone notifications are unverified alerts only and never activate a subscription. Super Admin must independently verify the bank credit.</div>}
 <section className="platform-panel" style={{marginTop:16}}><div className="platform-panel-head"><div><h2><Wallet size={16} style={{verticalAlign:"-3px",marginRight:7}}/>Pay by QR / UPI</h2><p>Choose a plan below for a prefilled amount QR and direct UPI-app link</p></div><span className="saas-pill">Manual verification</span></div>
 <div style={{fontSize:10,color:"#8a7c82",marginBottom:10}}>The QR image below is a static backup. For an exact prefilled amount, select a plan and use its plan-specific QR in checkout.</div>
 <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:20,alignItems:"center"}}>
  <div style={{background:"#fbf8f7",border:"1px dashed #e7dce0",borderRadius:13,minHeight:180,display:"grid",placeItems:"center",padding:12}}>{settings?.qr_image_url&&!qrLoadFailed?<img src={settings.qr_image_url} alt="TapMenu payment QR code" onLoad={()=>setQrLoadFailed(false)} onError={()=>setQrLoadFailed(true)} style={{width:"100%",maxWidth:230,aspectRatio:"1",objectFit:"contain",borderRadius:8}}/>:<div style={{textAlign:"center",color:qrLoadFailed?"#a62d49":"#998b91",fontSize:10}}><CreditCard size={28}/><p>{qrLoadFailed?"Payment QR could not be loaded. Please contact TapMenu support.":"Payment QR will appear here once configured by TapMenu."}</p></div>}</div>
  <div><p style={{fontSize:11,color:"#6f6066",lineHeight:1.7,whiteSpace:"pre-wrap"}}>{settings?.payment_instructions||"Choose a plan below, pay using the QR code and submit your UTR/reference number."}</p>{settings?.whatsapp_number&&<a className="saas-button" href={whatsapp?"https://wa.me/"+whatsapp+"?text="+encodeURIComponent("Hello TapMenu team, I need help with my subscription payment for "+(membership?.name??"my restaurant")+"."):undefined} target="_blank" rel="noreferrer" style={{display:"inline-flex",alignItems:"center",gap:7,textDecoration:"none",marginTop:7}}><MessageCircle size={14}/> Contact us on WhatsApp</a>}</div>
 </div></section>
 <section className="platform-panel" style={{marginTop:16,border:"1px solid #ead9b6",background:"#fffdf8"}}>
  <div className="platform-panel-head"><div><h2>Android payment notification companion</h2><p>Optional phone alerts from UPI apps, banks and SMS notifications</p></div><span className="saas-pill trialing">Beta</span></div>
  <p className="saas-note">Choose the same plan in the companion app. When it detects a possible incoming-credit notification, the companion records an unverified alert for Super Admin review. It never activates a plan. Super Admin must independently verify the bank credit before approval. Phone notifications can be spoofed and are not proof of payment.</p>
  <a className="saas-button secondary" href="https://github.com/techstudio-88/Resturent/blob/feat/payment-notification-companion/android/payment-companion/README.md" target="_blank" rel="noreferrer" style={{display:"inline-flex",alignItems:"center",textDecoration:"none",marginTop:8}}>Android setup guide</a>
 </section>
 {subscription?.subscription_plans&&<section className="platform-panel" style={{marginTop:16}}><div className="platform-panel-head"><div><h2>What your plan includes</h2><p>Features and capacity configured for this subscription</p></div><span className="saas-pill">{subscription.subscription_plans.name}</span></div><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:10}}>{Object.entries(subscription.subscription_plans.limits??{}).map(([key,value])=><div key={key} style={{padding:13,border:"1px solid #eee5e8",borderRadius:10,background:"#fff"}}><span className="saas-eyebrow">{key.replace(/([A-Z])/g," $1").replaceAll("_"," ")}</span><div style={{font:"800 20px Manrope",marginTop:6}}>{String(value)}</div><small style={{color:"#95898e",fontSize:10}}>Plan limit</small></div>)}</div><div style={{display:"flex",flexWrap:"wrap",gap:8,marginTop:13}}>{(subscription.subscription_plans.features??[]).map(feature=><span key={feature} className="saas-pill active">{feature.replaceAll("_"," ")}</span>)}</div></section>}
 <div style={{display:"flex",justifyContent:"space-between",alignItems:"end",marginTop:28,gap:12}}><div><div className="saas-eyebrow">UPGRADE YOUR WORKSPACE</div><h2 style={{font:"800 21px Manrope",margin:"7px 0 0"}}>Choose a subscription</h2></div></div>
 <div className="pricing-grid">{plans.map(p=><article className="pricing-card" key={p.id}><span className="saas-eyebrow">{p.billing_interval.toUpperCase()}</span><h3>{p.name}</h3><p className="saas-subtitle">{p.description}</p><div className="pricing-price">{money(p.price_paise)}<small> / {p.billing_interval}</small></div><ul className="pricing-features">{(p.features??[]).map(f=><li key={f}><CheckCircle2 size={13} color="#28714c"/>{f.replaceAll("_"," ")}</li>)}<li><CheckCircle2 size={13} color="#28714c"/>{p.limits.maxTables??"Flexible"} tables</li><li><CheckCircle2 size={13} color="#28714c"/>{p.limits.maxBranches??"Flexible"} branches</li></ul><button className="saas-button" disabled={busy||!["owner","manager"].includes(membership?.role??"")} onClick={()=>void openPlanPayment(p)}>{busy?"Creating request…":"Pay with UPI"} <ShieldCheck size={13}/></button></article>)}</div>
 <section className="platform-panel" style={{marginTop:18}}><div className="platform-panel-head"><div><h2>Payment history</h2><p>Track your UPI payment requests and verification status</p></div><div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}><span className="saas-pill">{payments.length} submissions</span><button className="saas-button secondary" onClick={exportPaymentHistory} disabled={!filteredPayments.length}><Upload size={13}/> Export CSV</button></div></div>
 {payments.length===0?<div className="saas-empty">No payment requests created yet.</div>:<><div style={{display:"grid",gridTemplateColumns:"minmax(160px,1fr) minmax(130px,190px)",gap:9,marginBottom:12}}><input aria-label="Search payment history" placeholder="Search plan or UTR…" value={paymentQuery} onChange={e=>setPaymentQuery(e.target.value)} style={{height:35,border:"1px solid #eee5e8",borderRadius:8,padding:"0 10px",fontSize:10}}/><select aria-label="Filter payment history" value={paymentFilter} onChange={e=>setPaymentFilter(e.target.value)} style={{height:35,border:"1px solid #eee5e8",borderRadius:8,padding:"0 10px",fontSize:10,background:"#fff"}}><option value="all">All statuses</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></div>{filteredPayments.length===0?<div className="saas-empty">No payment records match this filter.</div>:<div className="platform-table-wrap"><table className="platform-table"><thead><tr><th>PLAN</th><th>AMOUNT</th><th>UTR / REFERENCE</th><th>STATUS</th><th>DATE</th></tr></thead><tbody>{filteredPayments.map(p=><tr key={p.id}><td><strong>{p.subscription_plans?.name??"Plan"}</strong><small>{p.subscription_plans?.billing_interval??""}</small></td><td>{money(p.amount_paise)}</td><td>{p.customer_note?.startsWith("[TAPMENU_UPI_INTENT_REQUEST]")?"Request · "+p.utr_reference:p.customer_note?.startsWith("[TAPMENU_NOTIFICATION_ALERT]")?"Phone alert · "+p.utr_reference:p.utr_reference}</td><td><span className={"saas-pill "+(p.status==="approved"?"active":p.status==="rejected"?"expired":"trialing")}>{p.customer_note?.includes("[TAPMENU_NOTIFICATION_AMBIGUOUS:")&&p.status==="pending"?"Phone alert · manual match required":p.customer_note?.startsWith("[TAPMENU_NOTIFICATION_ALERT]")&&p.status==="pending"?"Phone alert · awaiting verification":p.customer_note?.startsWith("[TAPMENU_UPI_INTENT_REQUEST]")&&p.status==="pending"?"UPI request · awaiting alert":p.status}</span>{p.admin_note&&<small>{p.admin_note}</small>}</td><td>{date(p.created_at)}</td></tr>)}</tbody></table></div>}</>}
 </section>
 <p className="saas-note" style={{marginTop:18}}>Phone notifications are unverified review signals only and never enable access. Super Admin must independently verify the bank credit before approving a subscription. Never share OTPs, UPI PINs or banking passwords.</p>
 </div>

  {activationCelebration&&<div className="tm-plan-celebration" role="dialog" aria-modal="true" aria-labelledby="tm-plan-celebration-title"><div className="tm-plan-celebration-sparkles" aria-hidden="true">{Array.from({length:18},(_,i)=><i key={i}/>)}</div><div className="tm-plan-celebration-icon"><CheckCircle2 size={34}/></div><span className="saas-eyebrow">PAYMENT VERIFIED</span><h2 id="tm-plan-celebration-title">Your plan is active!</h2><p>Your subscription has been approved and your TapMenu workspace is ready. Enjoy a smoother service flow.</p><button className="saas-button" onClick={()=>setActivationCelebration(false)}>Continue to workspace <CheckCircle2 size={14}/></button></div>}
 {selectedPlan&&<div style={{position:"fixed",inset:0,zIndex:50,background:"#160c11bb",display:"grid",placeItems:"center",padding:14}}>
   <section className="platform-panel" style={{width:"min(520px,100%)",maxHeight:"92vh",overflow:"auto",boxShadow:"0 25px 80px #0004"}}>
    <div className="platform-panel-head">
     <div><span className="saas-eyebrow">SECURE UPI PAYMENT</span><h2 style={{marginTop:5}}>{selectedPlan.name} · {money(selectedPlan.price_paise)}</h2></div>
     <button className="saas-button secondary" onClick={()=>setSelectedPlan(null)}>Close</button>
    </div>
    <div className="saas-form">
     <div style={{display:"grid",gridTemplateColumns:"minmax(180px,220px) 1fr",gap:14,alignItems:"center",padding:12,border:"1px solid #eee5e8",borderRadius:12,background:"#fffaf7"}}>
      <div style={{minHeight:190,display:"grid",placeItems:"center",background:"#fff",border:"1px dashed #e7dce0",borderRadius:10,padding:8}}>
       {upiUri?<QRCodeSVG value={upiUri} size={176} level="M" includeMargin/>:<div style={{fontSize:10,color:"#927c7b",textAlign:"center"}}><CreditCard size={24}/><p>UPI ID is not configured. Contact TapMenu support.</p></div>}
      </div>
      <div>
       <strong style={{fontSize:12,color:"#32151e"}}>Scan to pay TapMenu</strong>
       <p className="saas-note" style={{marginTop:6}}>Payee UPI ID: <strong>{settings?.upi_id||"Not configured"}</strong></p>
       <p className="saas-note">Amount prefilled: <strong>{money(selectedPlan.price_paise)}</strong></p>
       <p className="saas-note">Payment reference: {paymentRef}</p>
       <p className="saas-note" style={{marginTop:6,whiteSpace:"pre-wrap"}}>{settings?.payment_instructions||"Scan the QR or open your UPI app to pay the exact plan amount."}</p>
       {upiUri&&<a className="saas-button" href={upiUri} style={{display:"inline-flex",alignItems:"center",textDecoration:"none",marginTop:8}}>Open UPI app <Wallet size={13}/></a>}
      </div>
     </div>
     <div className="saas-alert" style={{marginTop:10,border:"1px solid #ead9b6",background:"#fffaf0",color:"#805d20"}}>
      The TapMenu companion can record a possible incoming-credit notification for Super Admin review. Your plan remains inactive until the bank credit is independently verified and approved. UPI apps may allow the amount to be edited; verify the payee and amount before paying.
     </div>
     <div className="saas-alert" style={{marginTop:10,border:"1px solid #ead9b6",background:"#fffaf0",color:"#805d20"}}>
      Your payment request is saved and remains pending until it is reviewed; it will not auto-close after 24 hours. The companion must be signed in with the authorized TapMenu Super Admin account on the phone receiving credits for this platform UPI ID. It only auto-activates when exactly one open request matches the incoming amount. If multiple restaurants have the same amount pending, no tenant is guessed; Super Admin must match the bank credit manually.
     </div>
     <p className="saas-note">You can close this window after paying. The request remains in Payment history while the platform notification companion waits for the matching credit.</p>
     <div className="saas-form-actions"><button type="button" className="saas-button secondary" onClick={()=>setSelectedPlan(null)}>Done</button></div>
    </div>
   </section>
  </div>}

 <PortalMobileNav />
  </main>;
}
