"use client";
import { useCallback,useEffect,useMemo,useState } from "react";
import { useRouter } from "next/navigation";
import { Activity,ArrowLeft,BarChart3,CalendarDays,CreditCard,Download,RefreshCw,ShoppingBag,Wallet } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
type Order={id:string;order_no:number;status:string;total_paise:number;payment_status:string;payment_method:string|null;created_at:string};
type Item={order_id:string;name_snapshot:string;quantity:number;line_total_paise:number};
type Membership={restaurant_id:string;name:string;role:string};
const money=(n:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(n/100);
const shiftDateKey=(key:string,days:number)=>{const [y,m,d]=key.split("-").map(Number);const value=new Date(Date.UTC(y,m-1,d+days));return `${value.getUTCFullYear()}-${String(value.getUTCMonth()+1).padStart(2,"0")}-${String(value.getUTCDate()).padStart(2,"0")}`;};
const dateKeyInZone=(value:Date,timeZone:string)=>new Intl.DateTimeFormat("en-CA",{timeZone,year:"numeric",month:"2-digit",day:"2-digit"}).format(value);
const startOfDateInZone=(key:string,timeZone:string)=>{const noon=new Date(`${key}T12:00:00Z`);const offset=new Intl.DateTimeFormat("en-US",{timeZone,timeZoneName:"longOffset"}).formatToParts(noon).find(part=>part.type==="timeZoneName")?.value??"GMT+00:00";const match=offset.match(/GMT([+-])(\\d{2}):(\\d{2})/);const minutes=match?(match[1]==="+"?1:-1)*(Number(match[2])*60+Number(match[3])):0;return new Date(Date.parse(`${key}T00:00:00Z`)-minutes*60000).toISOString();};
const dateLabel=(key:string)=>new Intl.DateTimeFormat("en-IN",{weekday:"short",timeZone:"UTC"}).format(new Date(`${key}T00:00:00Z`));
export default function AnalyticsPage(){
 const router=useRouter();const [restaurant,setRestaurant]=useState<Membership|null>(null);const [timeZone,setTimeZone]=useState("Asia/Kolkata");const [orders,setOrders]=useState<Order[]>([]);const [items,setItems]=useState<Item[]>([]);
 const [range,setRange]=useState<7|30>(7);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [updated,setUpdated]=useState("");const [realtimeStatus,setRealtimeStatus]=useState<"connecting"|"live"|"offline">("connecting");
 const load=useCallback(async()=>{const s=getSupabaseBrowserClient();if(!s){router.replace("/login");return;}setLoading(true);setError("");const {data:ctx,error:e}=await s.rpc("get_my_tapmenu_context");if(e){setError(e.message);setLoading(false);return;}const c=(ctx??{}) as {memberships?:Membership[];is_platform_admin?:boolean};if(c.is_platform_admin&&!c.memberships?.length){router.replace("/platform");return;}const m=c.memberships?.[0];if(!m){router.replace("/billing");return;}setRestaurant(m);const {data:restaurantConfig}=await s.from("restaurants").select("timezone").eq("id",m.restaurant_id).maybeSingle();const zone=restaurantConfig?.timezone||"Asia/Kolkata";setTimeZone(zone);const todayKey=dateKeyInZone(new Date(),zone);const sinceKey=shiftDateKey(todayKey,-29);const {data:rows,error:oe}=await s.from("orders").select("id,order_no,status,total_paise,payment_status,payment_method,created_at").eq("restaurant_id",m.restaurant_id).gte("created_at",startOfDateInZone(sinceKey,zone)).lt("created_at",startOfDateInZone(shiftDateKey(todayKey,1),zone)).order("created_at",{ascending:false}).limit(3000);if(oe){setError(oe.message);setLoading(false);return;}const ordersData=(rows??[]) as Order[];setOrders(ordersData);if(ordersData.length){const {data:lineRows,error:ie}=await s.from("order_items").select("order_id,name_snapshot,quantity,line_total_paise").eq("restaurant_id",m.restaurant_id).in("order_id",ordersData.map(o=>o.id));if(ie){setError(ie.message);}else setItems((lineRows??[]) as Item[]);}else setItems([]);setUpdated(new Date().toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"}));setLoading(false);},[router]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{
  const s=getSupabaseBrowserClient();const restaurantId=restaurant?.restaurant_id;
  if(!s||!restaurantId)return;
  setRealtimeStatus("connecting");
  let timer:ReturnType<typeof setTimeout>|undefined;
  const channel=s.channel(`analytics-live-${restaurantId}`)
   .on("postgres_changes",{event:"*",schema:"public",table:"orders",filter:`restaurant_id=eq.${restaurantId}`},()=>{
    if(timer)clearTimeout(timer);
    timer=setTimeout(()=>{void load();},300);
   })
   .on("postgres_changes",{event:"*",schema:"public",table:"order_items",filter:`restaurant_id=eq.${restaurantId}`},()=>{
    if(timer)clearTimeout(timer);
    timer=setTimeout(()=>{void load();},300);
   })
   .subscribe(status=>setRealtimeStatus(status==="SUBSCRIBED"?"live":status==="CHANNEL_ERROR"||status==="TIMED_OUT"?"offline":"connecting"));
  return()=>{if(timer)clearTimeout(timer);void s.removeChannel(channel);};
 },[restaurant?.restaurant_id,load]);
 const filtered=useMemo(()=>{const cutoff=shiftDateKey(dateKeyInZone(new Date(),timeZone),-(range-1));return orders.filter(o=>dateKeyInZone(new Date(o.created_at),timeZone)>=cutoff);},[orders,range,timeZone]);
 const valid=filtered.filter(o=>!["cancelled","rejected"].includes(o.status));const paid=valid.filter(o=>o.payment_status==="paid");const collected=paid.reduce((n,o)=>n+o.total_paise,0);const pending=valid.filter(o=>o.payment_status!=="paid");const avg=paid.length?Math.round(collected/paid.length):0;
 const chart=useMemo(()=>{const todayKey=dateKeyInZone(new Date(),timeZone);return Array.from({length:range},(_,i)=>{const key=shiftDateKey(todayKey,-(range-1-i));const total=paid.filter(o=>dateKeyInZone(new Date(o.created_at),timeZone)===key).reduce((n,o)=>n+o.total_paise,0);const date=new Date(`${key}T00:00:00Z`);return {day:key,total,label:range===7?dateLabel(key):date.toLocaleDateString("en-IN",{day:"numeric",month:"short",timeZone:"UTC"})};});},[paid,range,timeZone]);
 const max=Math.max(1,...chart.map(x=>x.total));
 const topItems=useMemo(()=>{const map=new Map<string,{qty:number;value:number}>();const visibleOrderIds=new Set(filtered.map(o=>o.id));for(const item of items.filter(x=>visibleOrderIds.has(x.order_id))){const old=map.get(item.name_snapshot)||{qty:0,value:0};old.qty+=item.quantity;old.value+=item.line_total_paise;map.set(item.name_snapshot,old);}return [...map.entries()].map(([name,v])=>({name,...v})).sort((a,b)=>b.qty-a.qty).slice(0,6);},[items,filtered]);
 function exportAnalytics(){
  const visibleIds=new Set(filtered.map(o=>o.id));
  const itemText=new Map<string,string[]>();
  for(const item of items.filter(x=>visibleIds.has(x.order_id))){
   const old=itemText.get(item.order_id)||[];
   itemText.set(item.order_id,[...old, `${item.quantity} x ${item.name_snapshot}`]);
  }
  const data=filtered.map(o=>[o.order_no,o.status,o.payment_status,(o.total_paise/100).toFixed(2),new Date(o.created_at).toISOString(),(itemText.get(o.id)||[]).join("; ")]);
  const cell=(v:string|number)=>{const raw=String(v).replace(/[\r\n]+/g," ");const safe=/^[=+@\-]/.test(raw)?`'${raw}`:raw;return `"${safe.replace(/"/g,'""')}"`;};
  const csv=[["Order #","Status","Payment","Total INR","Created at","Items"],...data].map(row=>row.map(cell).join(",")).join("\r\n");
  const url=URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download=`tapmenu-analytics-${range}d-${new Date().toISOString().slice(0,10)}.csv`;a.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 const statuses=useMemo(()=>["placed","accepted","preparing","ready","served","completed","cancelled","rejected"].map(status=>({status,count:filtered.filter(o=>o.status===status).length})).filter(x=>x.count>0),[filtered]);
 const paymentMethods=useMemo(()=>{const map=new Map<string,number>();for(const order of paid){const key=(order.payment_method||"unspecified").replaceAll("_"," ");map.set(key,(map.get(key)||0)+1);}return [...map.entries()].map(([method,count])=>({method,count})).sort((a,b)=>b.count-a.count);},[paid]);
 if(loading)return <main className="auth-loading"><div className="auth-loading-mark">t.</div><span>Preparing your business insights…</span></main>;
 return <main className="saas-page"><header className="saas-topbar"><button onClick={()=>router.push("/")} style={{border:0,background:"transparent",color:"#f4e8ec",display:"flex",alignItems:"center",gap:8}}><ArrowLeft size={15}/> Workspace</button><div className="saas-brand">tapmenu<span className="period">.</span></div><Activity size={17}/></header><div className="saas-wrap"><div className="saas-eyebrow">WORKSPACE / BUSINESS INTELLIGENCE</div><h1 className="saas-title">Sales <span style={{color:"#a62d49"}}>analytics.</span></h1><p className="saas-subtitle">A clear view of {restaurant?.name}'s restaurant performance.</p>
 {error&&<div className="saas-alert error">{error}</div>}<div className="analytics-toolbar"><div className="analytics-range"><button className={range===7?"active":""} onClick={()=>setRange(7)}>7 days</button><button className={range===30?"active":""} onClick={()=>setRange(30)}>30 days</button></div><div className="analytics-toolbar-actions"><button className="saas-button secondary" onClick={exportAnalytics} disabled={!filtered.length}><Download size={13}/> Export CSV</button><button className="saas-button secondary" onClick={()=>void load()}><RefreshCw size={13}/> Refresh</button></div></div>
 <div className="platform-kpis analytics-kpis"><article className="platform-kpi"><span>PAYMENTS COLLECTED</span><strong>{money(collected)}</strong><small>Marked paid · {paid.length} orders</small></article><article className="platform-kpi"><span>VALID ORDERS</span><strong>{valid.length}</strong><small>Excludes cancelled / rejected</small></article><article className="platform-kpi"><span>AVERAGE PAID ORDER</span><strong>{money(avg)}</strong><small>Collected ÷ paid orders</small></article><article className="platform-kpi"><span>PAYMENT PENDING</span><strong>{pending.length}</strong><small>{money(pending.reduce((n,o)=>n+o.total_paise,0))} outstanding</small></article></div>
 <section className="platform-panel analytics-chart-panel"><div className="platform-panel-head"><div><h2><BarChart3 size={16} style={{verticalAlign:"-3px",marginRight:7}}/>Collected revenue</h2><p>Daily payments marked as paid · INR · {realtimeStatus==="live"?"Live":realtimeStatus==="offline"?"Refresh to sync":"Connecting"}</p></div><strong className="analytics-total">{money(collected)}</strong></div><div className={"analytics-bars "+(range===30?"monthly":"")}>{chart.map((d,i)=><div className="analytics-bar-col" key={d.day}><div className="analytics-bar-value">{d.total?money(d.total):""}</div><div className="analytics-bar-track"><div className="analytics-bar-fill" style={{height:(d.total/max*100)+"%"}}/></div><small>{range===7?d.label:(i%3===0||i===29?d.label:"")}</small></div>)}</div></section>
 <div className="analytics-grid"><section className="platform-panel"><div className="platform-panel-head"><div><h2><ShoppingBag size={16} style={{verticalAlign:"-3px",marginRight:7}}/>Best-selling items</h2><p>Based on item quantities in the selected period</p></div></div>{topItems.length?<div className="analytics-list">{topItems.map((x,i)=><div className="analytics-list-row" key={x.name}><span className="analytics-rank">{i+1}</span><div className="analytics-item-name"><strong>{x.name}</strong><small>{x.qty} sold</small></div><b>{money(x.value)}</b></div>)}</div>:<div className="analytics-empty">No item sales in this period yet.</div>}</section>
 <section className="platform-panel"><div className="platform-panel-head"><div><h2><Wallet size={16} style={{verticalAlign:"-3px",marginRight:7}}/>Order status mix</h2><p>How orders moved through service</p></div></div>{statuses.length?<div className="analytics-list">{statuses.map(x=><div className="analytics-status-row" key={x.status}><span>{x.status.replace("_"," ")}</span><div><i style={{width:(x.count/Math.max(1,filtered.length)*100)+"%"}}/></div><b>{x.count}</b></div>)}</div>:<div className="analytics-empty">No orders in this period yet.</div>}</section><section className="platform-panel"><div className="platform-panel-head"><div><h2><CreditCard size={16} style={{verticalAlign:"-3px",marginRight:7}}/>Payment methods</h2><p>Paid orders by recorded payment method</p></div></div>{paymentMethods.length?<div className="analytics-list">{paymentMethods.map(x=><div className="analytics-status-row" key={x.method}><span>{x.method}</span><div><i style={{width:(x.count/Math.max(1,paid.length)*100)+"%"}}/></div><b>{x.count}</b></div>)}</div>:<div className="analytics-empty">Payment method data will appear after paid orders are recorded.</div>}</section></div>
 <p className="analytics-foot"><CalendarDays size={13}/> Showing {range} days · Last refreshed {updated}. Revenue uses payment status recorded in TapMenu; cash/UPI collected outside the app must be marked paid by staff.</p></div></main>;
}
