"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Droplets, LoaderCircle, Plus, Minus, CheckCircle2 } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { PortalMobileNav } from "@/components/portal-navigation";
import "./waiter.css";

type Member={restaurant_id:string;role:string};
type TableRow={id:string;code:string;label:string};
type OrderRow={id:string;order_no:number;table_id:string|null;table_code:string;status:string;payment_status:string;total_paise:number};
const money=(paise:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(paise/100);

export default function WaiterWaterPage(){
 const router=useRouter();
 const [tables,setTables]=useState<TableRow[]>([]);
 const [orders,setOrders]=useState<OrderRow[]>([]);
 const [tableCode,setTableCode]=useState("");
 const [orderId,setOrderId]=useState("");
 const [price,setPrice]=useState(0);
 const [qty,setQty]=useState(1);
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState("");
 const [success,setSuccess]=useState("");
 const load=useCallback(async()=>{
  const sb=getSupabaseBrowserClient();if(!sb){router.replace("/login");return;}
  setLoading(true);
  const {data:ctx,error:ctxError}=await sb.rpc("get_my_tapmenu_context");
  const member=((ctx??{}) as {memberships?:Member[];disabled?:boolean}).memberships?.[0];
  if(ctxError||(ctx as {disabled?:boolean}|null)?.disabled||!member||!["waiter","owner","manager"].includes(member.role)){router.replace("/login");return;}
  const [t,o]=await Promise.all([
   sb.from("tables").select("id,code,label").eq("restaurant_id",member.restaurant_id).eq("active",true).order("code"),
   sb.from("orders").select("id,order_no,table_id,table_code,status,payment_status,total_paise").eq("restaurant_id",member.restaurant_id).not("status","in","(completed,cancelled,rejected)").neq("payment_status","paid").order("created_at",{ascending:false})
  ]);
  if(t.error||o.error)setError(t.error?.message||o.error?.message||"Unable to load table orders.");
  setTables((t.data??[]) as TableRow[]);setOrders((o.data??[]) as OrderRow[]);setLoading(false);
 },[router]);
 useEffect(()=>{void load();},[load]);
 const tableOrders=useMemo(()=>orders.filter(o=>o.table_code===tableCode),[orders,tableCode]);
 useEffect(()=>{setOrderId(tableOrders[0]?.id??"");},[tableOrders]);
 async function addWater(){
  const sb=getSupabaseBrowserClient();if(!sb||!orderId)return;
  setSaving(true);setError("");setSuccess("");
  const {data,error:rpcError}=await sb.rpc("staff_add_water_bottle_to_table_order",{p_order_id:orderId,p_price_paise:price,p_quantity:qty});
  setSaving(false);
  if(rpcError){setError(rpcError.message);return;}
  const result=(data??{}) as {order_no?:number;total_paise?:number};
  setSuccess("Water added to Order #"+(result.order_no??"")+" · updated bill "+money(result.total_paise??0));
  setQty(1);await load();
 }
 return <main className="app-shell waiter-workspace"><PortalMobileNav/><section className="waiter-main">
  <header className="waiter-topbar"><div><span className="waiter-eyebrow">TABLE SERVICE</span><h1>Water service</h1><p>Record bottled water on the selected table bill.</p></div><Link href="/waiter" className="waiter-refresh"><ArrowLeft size={15}/> Dashboard</Link></header>
  {error&&<div className="waiter-error">{error}</div>}{success&&<div className="waiter-order-success"><CheckCircle2 size={17}/>{success}</div>}
  <section className="waiter-panel waiter-water-panel"><div className="waiter-panel-head"><div><span>STEP 1</span><h2>Select guest table</h2></div><Droplets size={20}/></div>
   {loading?<div className="waiter-empty">Loading active table orders…</div>:<div className="waiter-table-picker">{tables.map(t=><button key={t.id} type="button" className={tableCode===t.code?"selected":""} onClick={()=>setTableCode(t.code)}><strong>{t.label||"Table "+t.code}</strong><small>{orders.filter(o=>o.table_code===t.code).length} active bills</small></button>)}</div>}
   {tableCode&&<div className="waiter-water-details"><label>Open bill<select value={orderId} onChange={e=>setOrderId(e.target.value)}><option value="">Choose an unpaid order</option>{tableOrders.map(o=><option key={o.id} value={o.id}>Order #{o.order_no} · {o.status} · {money(o.total_paise)}</option>)}</select></label>
    <div className="waiter-water-price"><span>Water bottle price</span><div>{[{value:0,label:"Complimentary"},{value:2000,label:"₹20"},{value:3000,label:"₹30"}].map(p=><button key={p.value} type="button" className={price===p.value?"selected":""} onClick={()=>setPrice(p.value)}>{p.label}</button>)}</div></div>
    <div className="waiter-water-qty"><span>Quantity</span><button type="button" onClick={()=>setQty(q=>Math.max(1,q-1))}><Minus size={15}/></button><strong>{qty}</strong><button type="button" onClick={()=>setQty(q=>Math.min(50,q+1))}><Plus size={15}/></button></div>
    <button className="waiter-submit-order" type="button" disabled={!orderId||saving} onClick={()=>void addWater()}>{saving?<LoaderCircle className="waiter-spin"/>:<Droplets size={17}/>} {saving?"Adding to bill…":"Add water to table bill"}</button>
    {!tableOrders.length&&<p className="waiter-water-hint">No unpaid open bill found for this table. Create a guest order first, or use the guest request inbox to respond to a complimentary water request.</p>}
   </div>}
  </section>
 </section></main>;
}
