"use client";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {useRouter} from "next/navigation";
import {Activity,ArrowDownLeft,ArrowUpRight,CheckCircle2,Clock3,Download,IndianRupee,LoaderCircle,Printer,RefreshCw,Search,Wallet,X} from "lucide-react";
import {getSupabaseBrowserClient} from "@/lib/supabase/client";
import {PortalMobileNav} from "@/components/portal-navigation";
import "./cashier.css";

type Membership={restaurant_id:string;name:string;role:string};
type Order={id:string;order_no:number;order_type:string;status:string;total_paise:number;subtotal_paise:number;discount_paise:number;tax_paise:number;service_charge_paise:number;fees_paise:number;table_code:string;created_at:string;payment_status:string;payment_method:string;notes:string};
type Item={id:string;order_id:string;name_snapshot:string;variant_name_snapshot:string|null;quantity:number;unit_price_paise:number;line_total_paise:number;instructions:string};
type Payment={id:string;order_id:string;method:string;amount_paise:number;status:string;external_ref:string|null;paid_at:string|null;created_at:string;recorded_by:string|null};
type Shift={id:string;opening_cash_paise:number;expected_cash_paise:number;closing_cash_paise:number|null;status:string;opened_at:string;closed_at:string|null;notes:string};
type Movement={id:string;movement_type:string;amount_paise:number;reason:string;created_at:string};
const inr=(p:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",minimumFractionDigits:2,maximumFractionDigits:2}).format(p/100);
const parsePaise=(value:string)=>{const v=value.trim();if(!/^\d{1,8}(?:\.\d{1,2})?$/.test(v))return null;const paise=Math.round(Number(v)*100);return Number.isSafeInteger(paise)&&paise<=2147483647?paise:null;};
const today=(d:string)=>new Date(d).toDateString()===new Date().toDateString();
const methods=[{id:"cash",label:"Cash"},{id:"upi",label:"UPI"},{id:"card",label:"Card"}];

export default function CashierPage(){
 const router=useRouter();
 const [restaurant,setRestaurant]=useState<Membership|null>(null),[userId,setUserId]=useState("");
 const [orders,setOrders]=useState<Order[]>([]),[items,setItems]=useState<Item[]>([]),[payments,setPayments]=useState<Payment[]>([]);
 const [shift,setShift]=useState<Shift|null>(null),[movements,setMovements]=useState<Movement[]>([]);
 const [loading,setLoading]=useState(true),[refreshing,setRefreshing]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [tab,setTab]=useState("overview"),[filter,setFilter]=useState("pending"),[query,setQuery]=useState("");
 const [selected,setSelected]=useState<Order|null>(null),[method,setMethod]=useState("cash"),[amount,setAmount]=useState(""),[reference,setReference]=useState(""),[busy,setBusy]=useState(false);
 const [openingCash,setOpeningCash]=useState("0"),[closingCash,setClosingCash]=useState(""),[movementType,setMovementType]=useState("cash_in"),[movementAmount,setMovementAmount]=useState(""),[movementReason,setMovementReason]=useState("");
 const [showMovement,setShowMovement]=useState(false);
 const closeBillRef=useRef<HTMLButtonElement|null>(null);
 const load=useCallback(async(silent=false)=>{
  const s=getSupabaseBrowserClient();if(!s){router.replace("/login");return;}
  if(!silent)setLoading(true);else setRefreshing(true);setError("");
  const {data:auth}=await s.auth.getSession();if(!auth.session){router.replace("/login");return;}setUserId(auth.session.user.id);
  const {data:ctx,error:ctxError}=await s.rpc("get_my_tapmenu_context");
  const c=(ctx??{}) as {disabled?:boolean;memberships?:Membership[]};const m=c.memberships?.[0];
  if(ctxError||c.disabled||!m){router.replace("/login");return;}
  if(!["cashier","owner","manager"].includes(m.role)){router.replace(m.role==="waiter"?"/waiter":"/workspace");return;}
  setRestaurant(m);
  const [o,i,p,sh]=await Promise.all([
   s.from("orders").select("id,order_no,order_type,status,total_paise,subtotal_paise,discount_paise,tax_paise,service_charge_paise,fees_paise,table_code,created_at,payment_status,payment_method,notes").eq("restaurant_id",m.restaurant_id).order("created_at",{ascending:false}).limit(150),
   s.from("order_items").select("id,order_id,name_snapshot,variant_name_snapshot,quantity,unit_price_paise,line_total_paise,instructions").eq("restaurant_id",m.restaurant_id).order("id"),
   s.from("payment_records").select("id,order_id,method,amount_paise,status,external_ref,paid_at,created_at,recorded_by").eq("restaurant_id",m.restaurant_id).order("created_at",{ascending:false}).limit(250),
   s.from("cashier_shifts").select("id,opening_cash_paise,expected_cash_paise,closing_cash_paise,status,opened_at,closed_at,notes").eq("restaurant_id",m.restaurant_id).eq("cashier_user_id",auth.session.user.id).eq("status","open").maybeSingle()
  ]);
  const failure=o.error||i.error||p.error||sh.error;if(failure){setError(failure.message);setLoading(false);setRefreshing(false);return;}
  setOrders((o.data??[]) as Order[]);setItems((i.data??[]) as Item[]);setPayments((p.data??[]) as Payment[]);setShift(sh.data as Shift|null);
  if(sh.data){const {data:mv,error:mvError}=await s.from("cashier_cash_movements").select("id,movement_type,amount_paise,reason,created_at").eq("shift_id",sh.data.id).order("created_at",{ascending:false}).limit(100);if(mvError)setError(mvError.message);setMovements((mv??[]) as Movement[]);}else setMovements([]);
  setLoading(false);setRefreshing(false);
 },[router]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{const sync=()=>setTab((window.location.hash||"#overview").slice(1));sync();window.addEventListener("hashchange",sync);return()=>window.removeEventListener("hashchange",sync);},[]);
 useEffect(()=>{if(!selected)return;const previousOverflow=document.body.style.overflow;document.body.style.overflow="hidden";const onKeyDown=(event:KeyboardEvent)=>{if(event.key==="Escape"&&!busy)setSelected(null);};window.addEventListener("keydown",onKeyDown);closeBillRef.current?.focus();return()=>{document.body.style.overflow=previousOverflow;window.removeEventListener("keydown",onKeyDown);};},[selected,busy]);
 const paidFor=(id:string)=>payments.filter(p=>p.order_id===id&&p.status==="paid").reduce((s,p)=>s+p.amount_paise,0);
 const dueFor=(o:Order)=>Math.max(0,o.total_paise-paidFor(o.id));
 const filtered=useMemo(()=>orders.filter(o=>{
  const due=dueFor(o);
  const ok=filter==="all"||(filter==="pending"?due>0&&o.status!=="cancelled":filter==="paid"?due===0:!["completed","cancelled"].includes(o.status));
  return ok&&(String(o.order_no)+" "+o.table_code+" "+o.status).toLowerCase().includes(query.trim().toLowerCase());
 }),[orders,payments,filter,query]);
 const paidToday=payments.filter(p=>p.status==="paid"&&p.paid_at&&today(p.paid_at));
 const collectedToday=paidToday.reduce((s,p)=>s+p.amount_paise,0);
 const pendingTotal=orders.reduce((s,o)=>s+dueFor(o),0);
 const todaySales=orders.filter(o=>today(o.created_at)&&o.status!=="cancelled").reduce((s,o)=>s+o.total_paise,0);
 const shiftCashPaid=shift?payments.filter(p=>p.status==="paid"&&p.method==="cash"&&p.recorded_by===userId&&p.paid_at&&new Date(p.paid_at)>=new Date(shift.opened_at)).reduce((s,p)=>s+p.amount_paise,0):0;
 const shiftCashIn=movements.filter(m=>m.movement_type==="cash_in").reduce((s,m)=>s+m.amount_paise,0);
 const shiftCashOut=movements.filter(m=>m.movement_type==="cash_out").reduce((s,m)=>s+m.amount_paise,0);
 const shiftExpectedCash=shift?Math.max(0,shift.opening_cash_paise+shiftCashPaid+shiftCashIn-shiftCashOut):0;
 const selectedDue=selected?dueFor(selected):0;
 async function collectPayment(){
  const s=getSupabaseBrowserClient();if(!s||!selected)return;
  const paise=parsePaise(amount);
  if(paise===null||paise<=0||paise>selectedDue){setError("Enter a valid amount with up to 2 decimal places, within the remaining balance.");return;}
  if(method!=="cash"&&!reference.trim()){setError("Enter the payment reference after verifying the payment in the provider app/terminal.");return;}
  if(!window.confirm("Confirm that "+inr(paise)+" has actually been received via "+method.toUpperCase()+"?"))return;
  setBusy(true);setError("");setNotice("");
  const {data,error:e}=await s.rpc("cashier_collect_payment",{p_order_id:selected.id,p_method:method,p_amount_paise:paise,p_external_ref:reference.trim()});
  setBusy(false);if(e){setError(e.message);return;}
  const result=(data??{}) as {due_paise?:number;payment_status?:string};
  setNotice(result.payment_status==="paid"?"Bill fully paid and verified.":"Payment recorded. Remaining balance: "+inr(result.due_paise??0));
  setSelected(null);setAmount("");setReference("");await load(true);
 }
 async function openShift(){
  const s=getSupabaseBrowserClient();if(!s)return;const paise=parsePaise(openingCash);
  if(paise===null||paise<0){setError("Enter valid opening cash with up to 2 decimal places.");return;}
  setBusy(true);setError("");const {error:e}=await s.rpc("cashier_open_shift",{p_restaurant_id:restaurant?.restaurant_id??"",p_opening_cash_paise:paise});setBusy(false);
  if(e){setError(e.message);return;}setNotice("Cashier shift opened.");await load(true);
 }
 async function recordMovement(){
  const s=getSupabaseBrowserClient();if(!s||!shift)return;const paise=parsePaise(movementAmount);
  if(paise===null||paise<=0||movementReason.trim().length<3){setError("Enter a valid amount (up to 2 decimals) and reason.");return;}
  setBusy(true);const {error:e}=await s.rpc("cashier_record_cash_movement",{p_shift_id:shift.id,p_movement_type:movementType,p_amount_paise:paise,p_reason:movementReason.trim()});setBusy(false);
  if(e){setError(e.message);return;}setShowMovement(false);setMovementAmount("");setMovementReason("");setNotice("Cash movement recorded.");await load(true);
 }
 async function closeShift(){
  const s=getSupabaseBrowserClient();if(!s||!shift)return;const paise=parsePaise(closingCash);
  if(paise===null||paise<0){setError("Enter the counted cash amount with up to 2 decimal places.");return;}
  if(!window.confirm("Close this shift using the counted cash amount?"))return;
  setBusy(true);const {data,error:e}=await s.rpc("cashier_close_shift",{p_shift_id:shift.id,p_counted_cash_paise:paise,p_notes:"Cashier shift closed from workspace"});setBusy(false);
  if(e){setError(e.message);return;}const result=(data??{}) as {expected_cash_paise?:number;difference_paise?:number};
  setNotice("Shift closed. Expected "+inr(result.expected_cash_paise??0)+" · Difference "+inr(result.difference_paise??0));setClosingCash("");await load(true);
 }
 function exportPayments(){
  const rows=[["Order","Method","Amount INR","Status","Reference","Paid at"],...payments.map(p=>[String(orders.find(o=>o.id===p.order_id)?.order_no??""),p.method,(p.amount_paise/100).toFixed(2),p.status,p.external_ref??"",p.paid_at??""])];
  const csv="\uFEFF"+rows.map(row=>row.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(",")).join("\r\n");
  const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="tapmenu-cashier-payments.csv";a.click();URL.revokeObjectURL(url);
 }
 const selectedItems=selected?items.filter(i=>i.order_id===selected.id):[];
 const selectedPayments=selected?payments.filter(p=>p.order_id===selected.id&&p.status==="paid").sort((a,b)=>new Date(a.paid_at??a.created_at).getTime()-new Date(b.paid_at??b.created_at).getTime()):[];
 const selectedPaid=selectedPayments.reduce((sum,p)=>sum+p.amount_paise,0);
 return <main className="app-shell waiter-workspace cashier-shell"><PortalMobileNav/><section className="waiter-main cashier-main">
  <header className="cashier-header"><div><span className="waiter-eyebrow">TAPMENU · CASHIER DESK</span><h1>Cashier <em>Workspace</em></h1><p>Live bills, secure payment collection and shift reconciliation.</p></div><div className="cashier-header-actions"><button type="button" className="cashier-new-pos" onClick={()=>router.push("/cashier/pos")}><IndianRupee size={15}/> New POS order</button><button type="button" className="cashier-refresh" onClick={()=>void load(true)} disabled={refreshing}><RefreshCw size={15} className={refreshing?"cashier-spin":""}/> Refresh</button></div></header>
  {error&&<div className="cashier-alert error" role="alert">{error}</div>}{notice&&<div className="cashier-alert success" role="status" aria-live="polite"><CheckCircle2 size={16}/>{notice}<button type="button" onClick={()=>setNotice("")}><X size={14}/></button></div>}
  <div className="cashier-stat-grid">
   <article><span>Today&apos;s sales</span><strong>{inr(todaySales)}</strong><small>Orders created today</small></article>
   <article><span>Collected today</span><strong>{inr(collectedToday)}</strong><small>Verified payments only</small></article>
   <article><span>Pending balance</span><strong>{inr(pendingTotal)}</strong><small>Across current bills</small></article>
   <article><span>Open bills</span><strong>{orders.filter(o=>dueFor(o)>0).length}</strong><small>Awaiting collection</small></article>
  </div>
  <div className="cashier-shift-banner"><div className="cashier-shift-icon"><Wallet size={21}/></div><div className="cashier-shift-copy"><strong>{shift?"Your shift is active":"Start your cashier shift"}</strong><span>{shift?"Opened "+new Date(shift.opened_at).toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"}):"Record opening drawer cash before collecting payments."}</span></div>{shift?<span className="cashier-live-pill">● SHIFT OPEN</span>:<div className="cashier-open-inline"><label>Opening cash ₹<input value={openingCash} onChange={e=>setOpeningCash(e.target.value)} inputMode="decimal"/></label><button type="button" disabled={busy} onClick={()=>void openShift()}>{busy?<LoaderCircle size={15}/>:<CheckCircle2 size={15}/>} Open shift</button></div>}</div>
  <div className="cashier-tabs">{[{id:"overview",label:"Overview"},{id:"billing",label:"Billing"},{id:"payments",label:"Payments"},{id:"shift",label:"My shift"},{id:"history",label:"History"}].map(t=><button key={t.id} type="button" className={tab===t.id?"active":""} onClick={()=>{setTab(t.id);if(t.id==="overview")history.replaceState(null,"",location.pathname);else location.hash=t.id;}}>{t.label}</button>)}</div>
  {(tab==="overview"||tab==="billing")&&<section className="cashier-panel"><div className="cashier-panel-heading"><div><span>LIVE ORDER QUEUE</span><h2>{tab==="overview"?"Bills needing attention":"All restaurant bills"}</h2></div><div className="cashier-filter-row"><label><Search size={15}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search order or table"/></label><select value={filter} onChange={e=>setFilter(e.target.value)}><option value="pending">Pending</option><option value="active">Active orders</option><option value="paid">Paid</option><option value="all">All bills</option></select></div></div>
   {loading?<div className="cashier-empty"><LoaderCircle className="cashier-spin"/> Loading bills…</div>:filtered.length===0?<div className="cashier-empty">No bills match this view.</div>:<div className="cashier-order-list">{filtered.map(o=><article key={o.id} className="cashier-order-card"><div className="cashier-order-main"><div className="cashier-order-number">#{o.order_no}<span>{o.order_type==="takeaway"?"Takeaway":"Table "+(o.table_code||"—")}</span></div><small>{new Date(o.created_at).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short"})} · {o.status}</small></div><div className="cashier-order-total"><strong>{inr(o.total_paise)}</strong><small className={dueFor(o)>0?"due":"paid"}>{dueFor(o)>0?inr(dueFor(o))+" due":"Paid"}</small></div><button type="button" onClick={()=>{setSelected(o);setAmount((dueFor(o)/100).toFixed(2));setMethod("cash");setReference("");}}>View bill <ArrowUpRight size={15}/></button></article>)}</div>}
  </section>}
  {(tab==="payments"||tab==="history")&&<section className="cashier-panel"><div className="cashier-panel-heading"><div><span>PAYMENT LEDGER</span><h2>{tab==="payments"?"Recent collections":"Full payment history"}</h2></div><button type="button" className="cashier-export" onClick={exportPayments}><Download size={15}/> Export CSV</button></div>
   {payments.length===0?<div className="cashier-empty">No payment records yet.</div>:<div className="cashier-table-wrap"><table><thead><tr><th>Order</th><th>Method</th><th>Amount</th><th>Status</th><th>Reference</th><th>Time</th></tr></thead><tbody>{payments.map(p=><tr key={p.id}><td>#{orders.find(o=>o.id===p.order_id)?.order_no??"—"}</td><td>{p.method.toUpperCase()}</td><td>{inr(p.amount_paise)}</td><td><span className={"cashier-status "+p.status}>{p.status}</span></td><td>{p.external_ref||"—"}</td><td>{p.paid_at?new Date(p.paid_at).toLocaleString("en-IN",{dateStyle:"short",timeStyle:"short"}):new Date(p.created_at).toLocaleString("en-IN",{dateStyle:"short",timeStyle:"short"})}</td></tr>)}</tbody></table></div>}
  </section>}
  {tab==="shift"&&<section className="cashier-panel"><div className="cashier-panel-heading"><div><span>DRAWER CONTROL</span><h2>Shift & cash reconciliation</h2></div>{shift&&<span className="cashier-live-pill">● SHIFT OPEN</span>}</div>
   {!shift?<div className="cashier-empty">No open shift. Start a shift using the opening cash field above.</div>:<>
    <div className="cashier-shift-metrics"><article><span>Opening cash</span><strong>{inr(shift.opening_cash_paise)}</strong></article><article><span>Expected cash (live)</span><strong>{inr(shiftExpectedCash)}</strong></article><article><span>Cash movements</span><strong>{movements.length}</strong></article></div>
    <div className="cashier-shift-actions"><button type="button" className="cashier-secondary" onClick={()=>{setMovementType("cash_in");setShowMovement(v=>!v);}}><ArrowDownLeft size={15}/> Record cash in/out</button></div>
    {showMovement&&<div className="cashier-movement-form"><select value={movementType} onChange={e=>setMovementType(e.target.value)}><option value="cash_in">Cash in</option><option value="cash_out">Cash out</option></select><input value={movementAmount} onChange={e=>setMovementAmount(e.target.value)} inputMode="decimal" placeholder="Amount ₹"/><input value={movementReason} onChange={e=>setMovementReason(e.target.value)} placeholder="Reason (required)"/><button type="button" disabled={busy} onClick={()=>void recordMovement()}>Save movement</button></div>}
    <div className="cashier-movement-list">{movements.map(m=><div key={m.id}><span className={m.movement_type}>{m.movement_type==="cash_in"?<ArrowDownLeft size={15}/>:<ArrowUpRight size={15}/>}</span><div><strong>{m.reason}</strong><small>{new Date(m.created_at).toLocaleString("en-IN")}</small></div><b>{m.movement_type==="cash_in"?"+":"−"}{inr(m.amount_paise)}</b></div>)}</div>
    <div className="cashier-close-form"><label>Counted cash in drawer ₹<input value={closingCash} onChange={e=>setClosingCash(e.target.value)} inputMode="decimal" placeholder="Enter actual cash counted"/></label><button type="button" disabled={busy||closingCash.trim()===""} onClick={()=>void closeShift()}>{busy?<LoaderCircle size={15}/>:<CheckCircle2 size={15}/>} Close shift & reconcile</button></div>
   </>}
  </section>}
  {tab==="overview"&&<section className="cashier-panel cashier-quick-panel"><div className="cashier-panel-heading"><div><span>QUICK ACCESS</span><h2>Cashier tools</h2></div></div><div className="cashier-quick-grid"><button type="button" onClick={()=>{setTab("billing");location.hash="billing";}}><IndianRupee size={19}/><strong>Collect a payment</strong><small>Open an unpaid bill</small></button><button type="button" onClick={()=>{setTab("shift");location.hash="shift";}}><Clock3 size={19}/><strong>Shift reconciliation</strong><small>Cash in, cash out and close</small></button><button type="button" onClick={()=>{setTab("payments");location.hash="payments";}}><Activity size={19}/><strong>Payment ledger</strong><small>View verified collections</small></button></div></section>}
 </section>
 {selected&&<div className="cashier-modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setSelected(null);}}><section className="cashier-bill-modal" role="dialog" aria-modal="true" aria-labelledby="cashier-bill-title">
  <header><div><span>TABLE {selected.table_code||"—"} · ORDER #{selected.order_no}</span><h2 id="cashier-bill-title">Bill details</h2></div><button ref={closeBillRef} type="button" onClick={()=>setSelected(null)} aria-label="Close bill details"><X size={18}/></button></header>
  <div className="cashier-bill-items">{selectedItems.map(i=><div key={i.id}><div><strong>{i.name_snapshot}{i.variant_name_snapshot?" · "+i.variant_name_snapshot:""}</strong><small>{i.instructions||" "}</small><small>{i.quantity} × {inr(i.unit_price_paise)}</small></div><b>{inr(i.line_total_paise)}</b></div>)}</div>
  <div className="cashier-bill-totals"><div><span>Subtotal</span><b>{inr(selected.subtotal_paise)}</b></div>{selected.discount_paise>0&&<div><span>Discount</span><b>−{inr(selected.discount_paise)}</b></div>}<div><span>Tax</span><b>{inr(selected.tax_paise)}</b></div><div><span>Service charge & fees</span><b>{inr(selected.service_charge_paise+selected.fees_paise)}</b></div><div className="grand"><span>Total</span><strong>{inr(selected.total_paise)}</strong></div><div className="grand due-row"><span>Remaining</span><strong>{inr(selectedDue)}</strong></div></div>
  {selectedDue>0&&selected.status!=="cancelled"?<div className="cashier-payment-form"><div className="cashier-payment-heading"><h3>Collect payment</h3><span>{inr(selectedDue)} due</span></div><div className="cashier-methods">{methods.map(m=><button key={m.id} type="button" className={method===m.id?"active":""} onClick={()=>setMethod(m.id)}>{m.label}</button>)}</div><div className="cashier-amount-tools"><label>Amount (₹)<input aria-label="Payment amount in rupees" value={amount} onChange={e=>setAmount(e.target.value)} inputMode="decimal" placeholder="0.00"/><small>Enter any amount up to the balance due</small></label><div><button type="button" onClick={()=>setAmount((selectedDue/100).toFixed(2))}>Full balance</button><button type="button" onClick={()=>setAmount((Math.floor(selectedDue/2)/100).toFixed(2))}>Half balance</button></div></div>{method!=="cash"&&<label>Payment reference / UTR<input aria-label="UPI or card payment reference" value={reference} onChange={e=>setReference(e.target.value)} placeholder="Enter verified transaction reference"/></label>}<small className="cashier-verification-note">UPI/card is recorded manually only after you confirm the successful transaction in the payment app or terminal. TapMenu does not verify bank settlement automatically.</small><button type="button" disabled={busy} onClick={()=>void collectPayment()}>{busy?<LoaderCircle size={16}/>:<CheckCircle2 size={16}/>} Record received payment</button></div>:selected.status==="cancelled"?<div className="cashier-cancelled-note">This order is cancelled. Payment collection is disabled.</div>:selectedDue>0?<div className="cashier-cancelled-note">This bill has an outstanding balance.</div>:<div className="cashier-paid-note"><CheckCircle2 size={17}/> This bill is fully paid.</div>}
  <section className="cashier-receipt-preview" aria-label="Payment receipt preview"><div className="cashier-receipt-brand"><span>TapMenu</span><small>PAYMENT RECEIPT</small></div><div className="cashier-receipt-meta"><span>Order <b>#{selected.order_no}</b></span><span>Type <b>{selected.order_type==="takeaway"?"Takeaway":"Dine-in · "+(selected.table_code||"—")}</b></span><span>Date <b>{new Date(selected.created_at).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short"})}</b></span></div><div className="cashier-receipt-lines"><div><span>Bill total</span><b>{inr(selected.total_paise)}</b></div><div><span>Received</span><b>{inr(selectedPaid)}</b></div><div className={selectedDue>0?"balance":"settled"}><span>{selectedDue>0?"Balance due":"Payment status"}</span><b>{selectedDue>0?inr(selectedDue):"PAID"}</b></div></div>{selectedPayments.length>0&&<div className="cashier-receipt-payments"><strong>Payment breakdown</strong>{selectedPayments.map(p=><div key={p.id}><span>{p.method.toUpperCase()} · {p.paid_at?new Date(p.paid_at).toLocaleString("en-IN",{dateStyle:"short",timeStyle:"short"}):"Recorded"}{p.external_ref?` · Ref ${p.external_ref}`:""}</span><b>{inr(p.amount_paise)}</b></div>)}</div>}<small className="cashier-receipt-footnote">Manual payment record · Not a tax invoice</small></section><section className="cashier-receipt-print" aria-hidden="true"><header><strong>TapMenu</strong><span>PAYMENT RECEIPT</span></header><p>Order #{selected.order_no} · {selected.order_type==="takeaway"?"Takeaway":"Table "+(selected.table_code||"—")}</p><p>{new Date(selected.created_at).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short"})}</p><hr/><h3>Items</h3>{selectedItems.map(i=><div key={i.id}><span>{i.quantity} × {i.name_snapshot}{i.variant_name_snapshot?` · ${i.variant_name_snapshot}`:""}</span><b>{inr(i.line_total_paise)}</b></div>)}<hr/><div><span>Subtotal</span><b>{inr(selected.subtotal_paise)}</b></div>{selected.discount_paise>0&&<div><span>Discount</span><b>−{inr(selected.discount_paise)}</b></div>}<div><span>Tax</span><b>{inr(selected.tax_paise)}</b></div><div><span>Service charge & fees</span><b>{inr(selected.service_charge_paise+selected.fees_paise)}</b></div><div className="receipt-total"><span>Total</span><b>{inr(selected.total_paise)}</b></div><div><span>Received</span><b>{inr(selectedPaid)}</b></div><div><span>Balance due</span><b>{inr(selectedDue)}</b></div>{selectedPayments.map(p=><div key={p.id}><span>{p.method.toUpperCase()} {p.external_ref?`· ${p.external_ref}`:""}</span><b>{inr(p.amount_paise)}</b></div>)}<footer>Thank you · Powered by TapMenu</footer></section><button type="button" className="cashier-print-button" onClick={()=>window.print()}><Printer size={15}/> Print receipt</button>
 </section></div>}
 </main>;
}
