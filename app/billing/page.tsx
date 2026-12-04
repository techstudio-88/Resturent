"use client";
import { FormEvent,useCallback,useEffect,useMemo,useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft,CheckCircle2,Clock3,CreditCard,LoaderCircle,RefreshCw,MessageCircle,ShieldCheck,Upload,Wallet } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { PortalMobileNav } from "@/components/portal-navigation";
type Membership={restaurant_id:string;name:string;role:string;status?:string;subscription_active?:boolean};
type Plan={id:string;code:string;name:string;description:string;price_paise:number;billing_interval:string;features:string[];limits:Record<string,number>};
type Subscription={id:string;status:string;starts_at:string;current_period_end:string|null;subscription_plans:Plan|null};
type BillingSettings={whatsapp_number:string;qr_image_url:string;payment_instructions:string};
type PaymentSubmission={id:string;amount_paise:number;utr_reference:string;status:string;proof_url:string;admin_note:string;created_at:string;subscription_plans:Pick<Plan,"name"|"billing_interval">|null};
const money=(n:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(n/100);
const date=(v:string|null)=>v?new Date(v).toLocaleDateString("en-IN",{day:"2-digit",month:"long",year:"numeric"}):"—";
export default function BillingPage(){
 const router=useRouter();
 const [membership,setMembership]=useState<Membership|null>(null);const [subscription,setSubscription]=useState<Subscription|null>(null);
 const [plans,setPlans]=useState<Plan[]>([]);const [settings,setSettings]=useState<BillingSettings|null>(null);const [payments,setPayments]=useState<PaymentSubmission[]>([]);
 const [loading,setLoading]=useState(true);const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [notice,setNotice]=useState("");const [paymentFilter,setPaymentFilter]=useState("all");const [paymentQuery,setPaymentQuery]=useState("");
 const [selectedPlan,setSelectedPlan]=useState<Plan|null>(null);const [utr,setUtr]=useState("");const [proofUrl,setProofUrl]=useState("");const [proofFile,setProofFile]=useState<File|null>(null);const [customerNote,setCustomerNote]=useState("");
 const load=useCallback(async()=>{
  const s=getSupabaseBrowserClient();if(!s){router.replace("/login");return;}const {data:auth}=await s.auth.getSession();if(!auth.session){router.replace("/login");return;}setLoading(true);setError("");
  const {data:ctx,error:ctxErr}=await s.rpc("get_my_billing_context");if(ctxErr){setError(ctxErr.message);setLoading(false);return;}
  const c=(ctx??{}) as {memberships?:Membership[];is_platform_admin?:boolean};if(c.is_platform_admin&&!c.memberships?.length){router.replace("/platform");return;}
  const m=c.memberships?.[0];if(!m){router.replace("/onboarding");return;}setMembership(m);
  const [sub,plan,config,history]=await Promise.all([
   s.from("subscriptions").select("id,status,starts_at,current_period_end,subscription_plans(id,code,name,description,price_paise,billing_interval,features,limits)").eq("restaurant_id",m.restaurant_id).maybeSingle(),
   s.from("subscription_plans").select("id,code,name,description,price_paise,billing_interval,features,limits").eq("is_active",true).in("billing_interval",["monthly","yearly"]).neq("code","trial").order("price_paise"),
   s.from("platform_billing_settings").select("whatsapp_number,qr_image_url,payment_instructions").eq("id",true).maybeSingle(),
   s.from("billing_payment_submissions").select("id,amount_paise,utr_reference,status,proof_url,admin_note,created_at,subscription_plans(name,billing_interval)").eq("restaurant_id",m.restaurant_id).order("created_at",{ascending:false}).limit(10)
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
 const isActive=Boolean(subscription&&(subscription.status==="active"||subscription.status==="trialing")&&(!subscription.current_period_end||new Date(subscription.current_period_end)>new Date()));
 const recentPending=payments.filter(p=>p.status==="pending");
 const recentApproved=payments.filter(p=>p.status==="approved");
 const recentRejected=payments.filter(p=>p.status==="rejected");
 const pendingAmount=recentPending.reduce((sum,p)=>sum+(p.amount_paise||0),0);
 const daysRemaining=subscription?.current_period_end?Math.ceil((new Date(subscription.current_period_end).getTime()-Date.now())/86400000):null;

 const whatsapp=settings?.whatsapp_number?.replace(/[^0-9]/g,"")??"";
 if(loading)return <main className="auth-loading"><div className="auth-loading-mark">t.</div><span>Loading subscription…</span></main>;
 return <main className="saas-page"><header className="saas-topbar"><button onClick={()=>router.push("/")} style={{background:"transparent",border:0,color:"#f2e6e9",display:"flex",alignItems:"center",gap:8,fontSize:11}}><ArrowLeft size={15}/> Workspace</button><div className="saas-brand">tapmenu<span className="period">.</span></div><button onClick={()=>void load()} style={{background:"transparent",border:0,color:"#f2e6e9"}}><RefreshCw size={15}/></button></header>
 <div className="saas-wrap"><div className="saas-eyebrow">ACCOUNT / SUBSCRIPTION & BILLING</div><h1 className="saas-title">Your plan, <span style={{color:"#a62d49"}}>your pace.</span></h1><p className="saas-subtitle">Manage your TapMenu subscription for {membership?.name}.</p>
 {error&&<div className="saas-alert error">{error}</div>}{notice&&<div className="saas-alert success">{notice}</div>}{membership?.status==="suspended"&&<div className="saas-alert error" style={{marginTop:12}}>This restaurant workspace is suspended by TapMenu. New orders are blocked. Contact TapMenu support to resolve the account and request restoration. Your billing history remains available.</div>}
 <section className="platform-panel" style={{marginTop:22}}><div className="platform-panel-head"><div><h2><CreditCard size={16} style={{verticalAlign:"-3px",marginRight:7}}/>Current subscription</h2><p>Your active billing period and service status</p></div><span className={"saas-pill "+(isActive?"active":"expired")}>{subscription?.status??"No subscription"}</span></div>
 {subscription?<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:14}}><div><span className="saas-eyebrow">CURRENT PLAN</span><div style={{font:"800 22px Manrope",marginTop:7}}>{subscription.subscription_plans?.name??"TapMenu plan"}</div><small style={{color:"#9a8c92",fontSize:10}}>{subscription.subscription_plans?.billing_interval??"—"}</small></div><div><span className="saas-eyebrow">STARTED ON</span><div style={{font:"700 15px Manrope",marginTop:10}}>{date(subscription.starts_at)}</div></div><div><span className="saas-eyebrow">CURRENT PERIOD ENDS</span><div style={{font:"700 15px Manrope",marginTop:10}}>{date(subscription.current_period_end)}</div></div></div>:<p className="saas-note">No subscription is linked to this workspace yet.</p>}
 {!isActive&&<div className="saas-alert error" style={{marginTop:15}}>Your subscription is inactive or expired. New guest orders may be blocked until access is renewed.</div>}
 {subscription?.status==="trialing"&&<div className="saas-alert success" style={{marginTop:15}}><Clock3 size={14} style={{verticalAlign:"-3px",marginRight:6}}/>You are on a 3-day evaluation period. Request a paid plan before your trial ends.</div>}
 </section>
 <section aria-label="Billing overview" style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",gap:10,marginTop:14}}>
  <article className="platform-panel" style={{padding:15}}><span className="saas-eyebrow">PLAN VALIDITY</span><div style={{font:"800 20px Manrope",marginTop:8}}>{daysRemaining===null?"—":daysRemaining<0?"Expired":daysRemaining+" days"}</div><small style={{color:"#95898e",fontSize:10}}>{subscription?.current_period_end?daysRemaining!==null&&daysRemaining<0?"Renewal required":"Until "+date(subscription.current_period_end):"No end date set"}</small></article>
  <article className="platform-panel" style={{padding:15}}><span className="saas-eyebrow">PENDING REVIEW</span><div style={{font:"800 20px Manrope",marginTop:8}}>{recentPending.length}</div><small style={{color:"#95898e",fontSize:10}}>{money(pendingAmount)} awaiting verification</small></article>
  <article className="platform-panel" style={{padding:15}}><span className="saas-eyebrow">APPROVED · RECENT 10</span><div style={{font:"800 20px Manrope",marginTop:8}}>{recentApproved.length}</div><small style={{color:"#95898e",fontSize:10}}>Verified submissions</small></article>
  <article className="platform-panel" style={{padding:15}}><span className="saas-eyebrow">NEEDS ATTENTION</span><div style={{font:"800 20px Manrope",marginTop:8}}>{recentRejected.length}</div><small style={{color:"#95898e",fontSize:10}}>Rejected in recent submissions</small></article>
 </section>
 {recentPending.length>0&&<div className="saas-alert" style={{marginTop:12,border:"1px solid #ead9b6",background:"#fffaf0",color:"#8a6425"}}><Clock3 size={14} style={{verticalAlign:"-3px",marginRight:6}}/>{recentPending.length} payment submission(s) are awaiting manual verification. Your current plan will remain unchanged until an administrator approves a submission.</div>}
 <section className="platform-panel" style={{marginTop:16}}><div className="platform-panel-head"><div><h2><Wallet size={16} style={{verticalAlign:"-3px",marginRight:7}}/>Pay by QR / UPI</h2><p>Scan the TapMenu QR and send payment confirmation</p></div><span className="saas-pill">Manual verification</span></div>
 <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:20,alignItems:"center"}}>
  <div style={{background:"#fbf8f7",border:"1px dashed #e7dce0",borderRadius:13,minHeight:180,display:"grid",placeItems:"center",padding:12}}>{settings?.qr_image_url?<img src={settings.qr_image_url} alt="TapMenu payment QR code" style={{width:"100%",maxWidth:230,aspectRatio:"1",objectFit:"contain",borderRadius:8}}/>:<div style={{textAlign:"center",color:"#998b91",fontSize:10}}><CreditCard size={28}/><p>Payment QR will appear here once configured by TapMenu.</p></div>}</div>
  <div><p style={{fontSize:11,color:"#6f6066",lineHeight:1.7,whiteSpace:"pre-wrap"}}>{settings?.payment_instructions||"Choose a plan below, pay using the QR code and submit your UTR/reference number."}</p>{settings?.whatsapp_number&&<a className="saas-button" href={whatsapp?"https://wa.me/"+whatsapp+"?text="+encodeURIComponent("Hello TapMenu team, I need help with my subscription payment for "+(membership?.name??"my restaurant")+"."):undefined} target="_blank" rel="noreferrer" style={{display:"inline-flex",alignItems:"center",gap:7,textDecoration:"none",marginTop:7}}><MessageCircle size={14}/> Contact us on WhatsApp</a>}</div>
 </div></section>
 <div style={{display:"flex",justifyContent:"space-between",alignItems:"end",marginTop:28,gap:12}}><div><div className="saas-eyebrow">UPGRADE YOUR WORKSPACE</div><h2 style={{font:"800 21px Manrope",margin:"7px 0 0"}}>Choose a subscription</h2></div></div>
 <div className="pricing-grid">{plans.map(p=><article className="pricing-card" key={p.id}><span className="saas-eyebrow">{p.billing_interval.toUpperCase()}</span><h3>{p.name}</h3><p className="saas-subtitle">{p.description}</p><div className="pricing-price">{money(p.price_paise)}<small> / {p.billing_interval}</small></div><ul className="pricing-features">{(p.features??[]).map(f=><li key={f}><CheckCircle2 size={13} color="#28714c"/>{f.replaceAll("_"," ")}</li>)}<li><CheckCircle2 size={13} color="#28714c"/>{p.limits.maxTables??"Flexible"} tables</li><li><CheckCircle2 size={13} color="#28714c"/>{p.limits.maxBranches??"Flexible"} branches</li></ul><button className="saas-button" disabled={!["owner","manager"].includes(membership?.role??"")} onClick={()=>setSelectedPlan(p)}>Pay & submit confirmation <ShieldCheck size={13}/></button></article>)}</div>
 <section className="platform-panel" style={{marginTop:18}}><div className="platform-panel-head"><div><h2>Payment history</h2><p>Track your submitted UTRs and verification status</p></div><div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}><span className="saas-pill">{payments.length} submissions</span><button className="saas-button secondary" onClick={exportPaymentHistory} disabled={!filteredPayments.length}><Upload size={13}/> Export CSV</button></div></div>
 {payments.length===0?<div className="saas-empty">No payment confirmations submitted yet.</div>:<><div style={{display:"grid",gridTemplateColumns:"minmax(160px,1fr) minmax(130px,190px)",gap:9,marginBottom:12}}><input aria-label="Search payment history" placeholder="Search plan or UTR…" value={paymentQuery} onChange={e=>setPaymentQuery(e.target.value)} style={{height:35,border:"1px solid #eee5e8",borderRadius:8,padding:"0 10px",fontSize:10}}/><select aria-label="Filter payment history" value={paymentFilter} onChange={e=>setPaymentFilter(e.target.value)} style={{height:35,border:"1px solid #eee5e8",borderRadius:8,padding:"0 10px",fontSize:10,background:"#fff"}}><option value="all">All statuses</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></div>{filteredPayments.length===0?<div className="saas-empty">No payment records match this filter.</div>:<div className="platform-table-wrap"><table className="platform-table"><thead><tr><th>PLAN</th><th>AMOUNT</th><th>UTR / REFERENCE</th><th>STATUS</th><th>DATE</th></tr></thead><tbody>{filteredPayments.map(p=><tr key={p.id}><td><strong>{p.subscription_plans?.name??"Plan"}</strong><small>{p.subscription_plans?.billing_interval??""}</small></td><td>{money(p.amount_paise)}</td><td>{p.utr_reference}</td><td><span className={"saas-pill "+(p.status==="approved"?"active":p.status==="rejected"?"expired":"trialing")}>{p.status}</span>{p.admin_note&&<small>{p.admin_note}</small>}</td><td>{date(p.created_at)}</td></tr>)}</tbody></table></div>}</>}
 </section>
 <p className="saas-note" style={{marginTop:18}}>Your plan becomes active only after a TapMenu administrator verifies the payment. Do not share OTPs, UPI PINs or banking passwords with anyone.</p>
 </div>
 {selectedPlan&&<div style={{position:"fixed",inset:0,zIndex:50,background:"#160c11bb",display:"grid",placeItems:"center",padding:14}}><section className="platform-panel" style={{width:"min(500px,100%)",maxHeight:"92vh",overflow:"auto",boxShadow:"0 25px 80px #0004"}}><div className="platform-panel-head"><div><span className="saas-eyebrow">PAYMENT CONFIRMATION</span><h2 style={{marginTop:5}}>{selectedPlan.name} · {money(selectedPlan.price_paise)}</h2></div><button className="saas-button secondary" onClick={()=>setSelectedPlan(null)}>Close</button></div>
 <form className="saas-form" onSubmit={submitPayment}><p className="saas-note">Pay using the QR code above, then enter the transaction reference from your UPI/bank app. Submission does not activate the plan automatically.</p><label>UTR / transaction reference<input required minLength={6} maxLength={40} pattern="[A-Za-z0-9-]+" value={utr} onChange={e=>setUtr(e.target.value)} placeholder="Enter UTR / reference number"/></label><label>Payment screenshot / receipt (optional)<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e=>setProofFile(e.target.files?.[0]??null)}/><small style={{color:"#9a8c92",fontSize:9}}>JPG, PNG, WebP or PDF · up to 5 MB {proofFile?`· ${proofFile.name}`:""}</small></label><label>Or paste a secure proof link (optional)<input type="url" value={proofUrl} onChange={e=>setProofUrl(e.target.value)} placeholder="https://…"/></label><label>Note (optional)<textarea value={customerNote} onChange={e=>setCustomerNote(e.target.value)} placeholder="Any additional payment details"/></label><div className="saas-form-actions"><button className="saas-button" disabled={busy}>{busy?<><LoaderCircle size={14}/> Submitting…</>:<>Submit for verification <Upload size={13}/></>}</button><button type="button" className="saas-button secondary" onClick={()=>setSelectedPlan(null)}>Cancel</button></div></form></section></div>}
 <PortalMobileNav />
  </main>;
}
