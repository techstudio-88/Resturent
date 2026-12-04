"use client";
import { FormEvent,useCallback,useEffect,useMemo,useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle,ArrowLeft,Download,LoaderCircle,Package,Plus,RefreshCw,Search } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Tables } from "@/types/database";
type InventoryItem=Tables<"inventory_items">;
type Membership={restaurant_id:string;name:string;role:string};
type Movement={id:string;item_name:string;unit:string;delta:number;reason:string;actor:string;created_at:string;movement_type?:"manual"|"consumption"|"restoration";order_no?:number|null};
const currency=(paise:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(paise/100);
const units=["kg","g","l","ml","pcs","pack","bottle","box"];
export default function InventoryPage(){
 const router=useRouter();const [workspace,setWorkspace]=useState<Membership|null>(null);const [items,setItems]=useState<InventoryItem[]>([]);
 const [movements,setMovements]=useState<Movement[]>([]);
 const [loading,setLoading]=useState(true);const [saving,setSaving]=useState(false);const [realtimeStatus,setRealtimeStatus]=useState<"connecting"|"live"|"offline">("connecting");const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const [search,setSearch]=useState("");const [filter,setFilter]=useState("all");const [showForm,setShowForm]=useState(false);
 const [name,setName]=useState("");const [unit,setUnit]=useState("kg");const [stock,setStock]=useState("0");const [lowStock,setLowStock]=useState("5");const [cost,setCost]=useState("0");const [adjustmentQty,setAdjustmentQty]=useState<Record<string,string>>({});const [adjustmentReason,setAdjustmentReason]=useState("Stock count adjustment");const [adjustingId,setAdjustingId]=useState("");const [toggleBusyId,setToggleBusyId]=useState("");
 const canManage=["owner","manager"].includes(workspace?.role??"");
 const load=useCallback(async()=>{const s=getSupabaseBrowserClient();if(!s){router.replace("/login");return;}setLoading(true);setError("");const {data:ctx,error:e}=await s.rpc("get_my_tapmenu_context");if(e){setError(e.message);setLoading(false);return;}const c=(ctx??{}) as {memberships?:Membership[];is_platform_admin?:boolean};if(c.is_platform_admin&&!c.memberships?.length){router.replace("/platform");return;}const m=c.memberships?.[0];if(!m){router.replace("/billing");return;}setWorkspace(m);const {data,error:queryError}=await s.from("inventory_items").select("*").eq("restaurant_id",m.restaurant_id).order("name");if(queryError)setError(queryError.message);else setItems((data??[]) as InventoryItem[]);if(["owner","manager"].includes(m.role)){const {data:history}=await s.rpc("get_inventory_movements",{p_restaurant_id:m.restaurant_id});setMovements((Array.isArray(history)?history:[]) as Movement[]);}setLoading(false);},[router]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{
  const s=getSupabaseBrowserClient();const restaurantId=workspace?.restaurant_id;
  if(!s||!restaurantId)return;
  setRealtimeStatus("connecting");
  let channel=s.channel(`inventory-live-${restaurantId}`)
   .on("postgres_changes",{event:"*",schema:"public",table:"inventory_items",filter:`restaurant_id=eq.${restaurantId}`},payload=>{
    if(payload.eventType==="DELETE"){
     const removed=(payload.old as {id?:string})?.id;
     if(removed)setItems(current=>current.filter(item=>item.id!==removed));
     return;
    }
    const incoming=payload.new as InventoryItem;
    if(!incoming?.id)return;
    setItems(current=>{
     const exists=current.some(item=>item.id===incoming.id);
     return (exists?current.map(item=>item.id===incoming.id?incoming:item):[...current,incoming])
      .sort((a,b)=>a.name.localeCompare(b.name));
    });
   })
  if(canManage)channel=channel.on("postgres_changes",{event:"*",schema:"public",table:"inventory_movements",filter:`restaurant_id=eq.${restaurantId}`},async()=>{
   const {data}=await s.rpc("get_inventory_movements",{p_restaurant_id:restaurantId});
   setMovements((Array.isArray(data)?data:[]) as Movement[]);
  });
  channel=channel.subscribe(status=>setRealtimeStatus(status==="SUBSCRIBED"?"live":status==="CHANNEL_ERROR"||status==="TIMED_OUT"?"offline":"connecting"));
  return()=>{void s.removeChannel(channel);};
 },[workspace?.restaurant_id,canManage]);
 const visible=useMemo(()=>items.filter(i=>(filter==="all"||(filter==="low"&&i.active&&i.stock<=i.low_stock_at)||(filter==="inactive"&&!i.active))&&i.name.toLowerCase().includes(search.toLowerCase())),[items,filter,search]);
 const lowCount=items.filter(i=>i.active&&i.stock<=i.low_stock_at).length;const stockValue=items.filter(i=>i.active).reduce((sum,item)=>sum+Number(item.stock)*item.cost_per_unit_paise,0);
 async function createItem(e:FormEvent){e.preventDefault();const s=getSupabaseBrowserClient();if(!s||!workspace||!canManage)return;const initialStock=Number(stock),reorderAt=Number(lowStock),unitCost=Number(cost);if(!name.trim()||![initialStock,reorderAt,unitCost].every(Number.isFinite)||initialStock<0||reorderAt<0||unitCost<0){setError("Enter a valid item name and non-negative stock, reorder level and unit cost.");return;}if(items.some(item=>item.name.trim().toLocaleLowerCase()===name.trim().toLocaleLowerCase())){setError("An inventory item with this name already exists.");return;}setSaving(true);setError("");setNotice("");const {data,error:e2}=await s.from("inventory_items").insert({restaurant_id:workspace.restaurant_id,name:name.trim(),unit,stock:initialStock,low_stock_at:reorderAt,cost_per_unit_paise:Math.round(unitCost*100)}).select("*").single();setSaving(false);if(e2){setError(e2.message);return;}setItems(old=>[...old,data as InventoryItem].sort((a,b)=>a.name.localeCompare(b.name)));setName("");setStock("0");setLowStock("5");setCost("0");setShowForm(false);setNotice("Inventory item added.");}
 async function adjust(item:InventoryItem,direction:number){const s=getSupabaseBrowserClient();if(!s||!workspace||!canManage)return;const amount=Number(adjustmentQty[item.id]??"1");if(!Number.isFinite(amount)||amount<=0||amount>1000000){setError("Enter a valid adjustment quantity greater than zero.");return;}setAdjustingId(item.id);setError("");const {data,error:e}=await s.rpc("staff_adjust_inventory",{p_item_id:item.id,p_delta:direction*amount,p_reason:adjustmentReason.trim()||"Stock adjustment"});setAdjustingId("");if(e){setError(e.message);return;}setItems(old=>old.map(x=>x.id===item.id?data as InventoryItem:x));const {data:history}=await s.rpc("get_inventory_movements",{p_restaurant_id:workspace.restaurant_id});setMovements((Array.isArray(history)?history:[]) as Movement[]);setNotice("Stock movement recorded.");}
 function exportInventory(){const safe=(value:string|number)=>{const raw=String(value).replace(/[\r\n]+/g," ");const protectedValue=/^[=+@\-]/.test(raw)?`'${raw}`:raw;return `"${protectedValue.replace(/"/g,'""')}"`;};const rows=[["Item","Unit","Current stock","Reorder level","Cost per unit INR","Estimated stock value INR","Status"],...visible.map(item=>[item.name,item.unit,Number(item.stock),Number(item.low_stock_at),(item.cost_per_unit_paise/100).toFixed(2),(Number(item.stock)*item.cost_per_unit_paise/100).toFixed(2),item.active?"Active":"Inactive"])];const csv=rows.map(row=>row.map(safe).join(",")).join("\r\n");const url=URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}));const link=document.createElement("a");link.href=url;link.download="tapmenu-inventory.csv";link.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);}
 function exportMovements(){
  const safe=(value:string|number)=>{const raw=String(value).replace(/[\\r\\n]+/g," ");const protectedValue=/^[=+@\\-]/.test(raw)?`'${raw}`:raw;return `"${protectedValue.replace(/"/g,'""')}"`;};
  const rows=[["Item","Movement","Quantity change","Unit","Order #","Reason","Staff","Created at"],...movements.map(m=>[
   m.item_name,m.movement_type??"manual",Number(m.delta),m.unit,m.order_no??"",m.reason,m.actor??"System",new Date(m.created_at).toISOString()
  ])];
  const csv=rows.map(row=>row.map(safe).join(",")).join("\\r\\n");
  const url=URL.createObjectURL(new Blob(["\\uFEFF",csv],{type:"text/csv;charset=utf-8"}));
  const link=document.createElement("a");link.href=url;link.download="tapmenu-stock-movements.csv";link.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 async function toggle(item:InventoryItem){
  const s=getSupabaseBrowserClient();if(!s||!workspace||!canManage||toggleBusyId)return;
  if(item.active&&!window.confirm("Pause "+item.name+"? It will no longer be available for new recipe assignments."))return;
  setToggleBusyId(item.id);setError("");setNotice("");
  const {data,error:e}=await s.from("inventory_items").update({active:!item.active,updated_at:new Date().toISOString()}).eq("id",item.id).eq("restaurant_id",workspace.restaurant_id).select("id,active").maybeSingle();
  setToggleBusyId("");
  if(e){setError(e.message);return;}
  if(!data){setError("No inventory item was updated. Check your access and try again.");return;}
  setItems(old=>old.map(x=>x.id===item.id?{...x,active:data.active}:x));setNotice(item.name+(data.active?" activated.":" paused."));
}

 if(loading)return <main className="auth-loading"><div className="auth-loading-mark">t.</div><span>Loading inventory…</span></main>;
 return <main className="saas-page"><header className="saas-topbar"><button onClick={()=>router.push("/")} style={{border:0,background:"transparent",color:"#f4e8ec",display:"flex",alignItems:"center",gap:8}}><ArrowLeft size={15}/> Workspace</button><div className="saas-brand">tapmenu<span className="period">.</span></div><Package size={17}/></header><div className="saas-wrap"><div className="saas-eyebrow">WORKSPACE / STOCK CONTROL</div><h1 className="saas-title">Inventory <span style={{color:"#a62d49"}}>management.</span></h1><p className="saas-subtitle">Track ingredients, supplies and stock levels for {workspace?.name}.</p>
 {error&&<div className="saas-alert error">{error}</div>}{notice&&<div className="saas-alert success">{notice}</div>}
 <div className="platform-kpis"><article className="platform-kpi"><span>ACTIVE ITEMS</span><strong>{items.filter(i=>i.active).length}</strong><small>Stock records</small></article><article className="platform-kpi"><span>LOW STOCK ALERTS</span><strong>{lowCount}</strong><small>At or below reorder level</small></article><article className="platform-kpi"><span>INACTIVE</span><strong>{items.filter(i=>!i.active).length}</strong><small>Archived items</small></article><article className="platform-kpi"><span>EST. STOCK VALUE</span><strong>{currency(stockValue)}</strong><small>Active stock at recorded cost</small></article></div>
 <section className="platform-panel" style={{marginTop:16}}><div className="platform-panel-head"><div><h2>Stock register</h2><p>Update quantities as stock is received or used</p></div><div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button className="saas-button secondary" onClick={exportInventory} disabled={!visible.length}><Download size={13}/> Export CSV</button><button className="saas-button secondary" onClick={()=>void load()}><RefreshCw size={13}/> Refresh</button>{canManage&&<button className="saas-button" onClick={()=>setShowForm(v=>!v)}><Plus size={13}/> Add item</button>}</div></div>
 <div className="inventory-toolbar"><div className="inventory-search"><Search size={14}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search inventory…"/></div><div className="inventory-filters">{[["all","All"],["low","Low stock"],["inactive","Inactive"]].map(([v,l])=><button key={v} className={filter===v?"active":""} onClick={()=>setFilter(v)}>{l}</button>)}</div></div>
 {showForm&&<form className="saas-form inventory-form" onSubmit={createItem}><div className="saas-form-row"><label>Item name<input required maxLength={100} value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Basmati rice"/></label><label>Unit<select value={unit} onChange={e=>setUnit(e.target.value)}>{units.map(u=><option key={u}>{u}</option>)}</select></label></div><div className="saas-form-row"><label>Opening stock<input type="number" min="0" step="0.01" value={stock} onChange={e=>setStock(e.target.value)}/></label><label>Low-stock alert at<input type="number" min="0" step="0.01" value={lowStock} onChange={e=>setLowStock(e.target.value)}/></label><label>Cost per unit (₹)<input type="number" min="0" step="0.01" value={cost} onChange={e=>setCost(e.target.value)}/></label></div><div className="saas-form-actions"><button className="saas-button" disabled={saving}>{saving?<><LoaderCircle size={13}/> Saving…</>:"Save inventory item"}</button><button type="button" className="saas-button secondary" onClick={()=>setShowForm(false)}>Cancel</button></div></form>}
 {canManage&&<div className="inventory-adjust-reason"><label>Stock adjustment reason<input value={adjustmentReason} maxLength={120} onChange={e=>setAdjustmentReason(e.target.value)} placeholder="e.g. Purchase received / wastage / stock count"/></label><span>Enter a quantity per item, then use + or − to record the movement.</span></div>}
 {visible.length===0?<div className="saas-empty">{items.length?"No items match this filter.":"No inventory items yet. Add your first ingredient or supply."}</div>:<div className="platform-table-wrap"><table className="platform-table inventory-table"><thead><tr><th>ITEM</th><th>IN STOCK</th><th>REORDER AT</th><th>COST / UNIT</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>{visible.map(item=>{const low=item.active&&item.stock<=item.low_stock_at;return <tr key={item.id}><td><strong>{item.name}</strong><small>{item.unit}</small></td><td><strong>{Number(item.stock).toLocaleString("en-IN")} {item.unit}</strong>{low&&<small className="inventory-low"><AlertTriangle size={11}/> Low stock</small>}</td><td>{Number(item.low_stock_at).toLocaleString("en-IN")} {item.unit}</td><td>{currency(item.cost_per_unit_paise)}</td><td><span className={"saas-pill "+(item.active?"active":"expired")}>{item.active?"Active":"Inactive"}</span></td><td><div className="inventory-actions"><input className="inventory-adjust-input" aria-label={`Adjustment quantity for ${item.name}`} type="number" min="0.0001" step="0.01" value={adjustmentQty[item.id]??"1"} onChange={e=>setAdjustmentQty(old=>({...old,[item.id]:e.target.value}))} disabled={!canManage||!item.active}/><button disabled={!canManage||!item.active||adjustingId===item.id} onClick={()=>void adjust(item,-1)}>−</button><button disabled={!canManage||!item.active||adjustingId===item.id} onClick={()=>void adjust(item,1)}>+</button>{canManage&&<button disabled={toggleBusyId===item.id} onClick={()=>void toggle(item)}>{toggleBusyId===item.id?"Saving…":item.active?"Pause":"Activate"}</button>}</div></td></tr>})}</tbody></table></div>}
 </section>{canManage&&<section className="platform-panel inventory-history"><div className="platform-panel-head"><div><h2>Recent stock movements</h2><p>Manual changes, order consumption and cancellation restorations are tracked</p></div><button className="saas-button secondary" onClick={exportMovements} disabled={!movements.length}><Download size={13}/> Export history</button></div>{movements.length?<div className="inventory-history-list">{movements.slice(0,12).map(m=><div key={m.id}><span className={Number(m.delta)>0?"movement-in":"movement-out"}>{Number(m.delta)>0?"+":""}{Number(m.delta)} {m.unit}</span><div><strong>{m.item_name}</strong><small>{m.movement_type==="consumption"?"Order consumption":m.movement_type==="restoration"?"Cancellation restoration":"Manual adjustment"}{m.order_no?` · Order #${m.order_no}`:""} · {m.reason} · {m.actor||"System"}</small></div><time>{new Date(m.created_at).toLocaleString("en-IN",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})}</time></div>)}</div>:<div className="analytics-empty">No stock movements recorded yet.</div>}</section>}<p className="saas-note" style={{marginTop:14}}>{realtimeStatus==="live"?"Live stock updates connected. ":realtimeStatus==="offline"?"Live updates offline; refresh to sync. ":"Connecting live stock updates. "}Stock changes are timestamped. Configured recipes deduct ingredients when kitchen preparation starts; cancelling an order restores the deducted quantities automatically. Items without a recipe do not consume stock.</p></div></main>;
}
