"use client";
import {useCallback,useEffect,useMemo,useState} from "react";
import {useRouter} from "next/navigation";
import {ArrowLeft,Check,LoaderCircle,Minus,Plus,Search,ShoppingBag,SlidersHorizontal,Utensils,X} from "lucide-react";
import Link from "next/link";
import {getSupabaseBrowserClient} from "@/lib/supabase/client";
import {PortalMobileNav} from "@/components/portal-navigation";
import "../waiter.css";

type Member={restaurant_id:string;role:string;name:string};
type DiningTable={id:string;code:string;label:string;active:boolean;seats:number};
type MenuItem={id:string;name:string;description:string;base_price_paise:number;category_id:string;available:boolean};
type Variant={id:string;item_id:string;name:string;price_delta_paise:number;is_default:boolean;available:boolean;sort:number};
type Group={id:string;name:string;kind:string;min_select:number;max_select:number;allow_quantity:boolean;max_qty:number;rule:Record<string,unknown>|null;sort:number};
type Option={id:string;group_id:string;name:string;price_paise:number;price_by_size:Record<string,number>;available:boolean;is_default:boolean;sort:number};
type ItemGroupLink={item_id:string;group_id:string;sort:number};
type CartLine={key:string;item:MenuItem;variant:Variant|null;optionIds:string[];optionNames:string[];optionTotal:number;quantity:number;instructions:string};
const rupees=(p:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(p/100);
const optionPrice=(o:Option,v:Variant|null)=>Number(o.price_by_size?.[(v?.name??"").toLowerCase()]??o.price_paise??0);

export default function WaiterNewOrderPage(){
 const router=useRouter();
 const [tables,setTables]=useState<DiningTable[]>([]),[menu,setMenu]=useState<MenuItem[]>([]);
 const [variants,setVariants]=useState<Variant[]>([]),[groups,setGroups]=useState<Group[]>([]),[options,setOptions]=useState<Option[]>([]),[links,setLinks]=useState<ItemGroupLink[]>([]);
 const [tableCode,setTableCode]=useState(""),[cart,setCart]=useState<CartLine[]>([]),[search,setSearch]=useState(""),[notes,setNotes]=useState("");
 const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState("");
 const [configItem,setConfigItem]=useState<MenuItem|null>(null),[configVariant,setConfigVariant]=useState<Variant|null>(null);
 const [selections,setSelections]=useState<Record<string,string[]>>({}),[dishNote,setDishNote]=useState(""),[dishQty,setDishQty]=useState(1);
 const load=useCallback(async()=>{
  const s=getSupabaseBrowserClient();if(!s){router.replace("/login");return;}setLoading(true);setError("");
  const {data:ctx,error:ctxErr}=await s.rpc("get_my_tapmenu_context");const c=(ctx??{}) as {disabled?:boolean;memberships?:Member[]};const m=c.memberships?.[0];
  if(ctxErr||c.disabled||!m||!["waiter","owner","manager"].includes(m.role)){router.replace("/login");return;}
  const [t,mi,v,l,g,o]=await Promise.all([
   s.from("tables").select("id,code,label,active,seats").eq("restaurant_id",m.restaurant_id).eq("active",true).order("code"),
   s.from("menu_items").select("id,name,description,base_price_paise,category_id,available").eq("restaurant_id",m.restaurant_id).eq("available",true).order("sort").limit(300),
   s.from("menu_item_variants").select("id,item_id,name,price_delta_paise,is_default,available,sort").eq("restaurant_id",m.restaurant_id).eq("available",true).order("sort"),
   s.from("menu_item_customization_groups").select("item_id,group_id,sort").eq("restaurant_id",m.restaurant_id).order("sort"),
   s.from("customization_groups").select("id,name,kind,min_select,max_select,allow_quantity,max_qty,rule,sort").eq("restaurant_id",m.restaurant_id).order("sort"),
   s.from("customization_options").select("id,group_id,name,price_paise,price_by_size,available,is_default,sort").eq("restaurant_id",m.restaurant_id).eq("available",true).order("sort")
  ]);
  const err=[t,mi,v,l,g,o].find(x=>x.error)?.error;if(err){setError(err.message);setLoading(false);return;}
  setTables((t.data??[]) as DiningTable[]);setMenu((mi.data??[]) as MenuItem[]);setVariants((v.data??[]) as Variant[]);
  setLinks((l.data??[]) as ItemGroupLink[]);setGroups((g.data??[]) as Group[]);setOptions((o.data??[]) as Option[]);setLoading(false);
 },[router]);
 useEffect(()=>{void load();},[load]);
 const filtered=useMemo(()=>menu.filter(i=>i.name.toLowerCase().includes(search.toLowerCase())||(i.description||"").toLowerCase().includes(search.toLowerCase())),[menu,search]);
 const linkedGroups=groups.filter(g=>configItem&&links.some(l=>l.item_id===configItem.id&&l.group_id===g.id)).filter(g=>{
  const rule=g.rule??{};const variantNames=Array.isArray(rule.variantNames)?rule.variantNames as string[]:[];
  if(variantNames.length&&!variantNames.some(n=>n.toLowerCase()===(configVariant?.name??"").toLowerCase()))return false;
  const when=Array.isArray(rule.whenOptionIds)?rule.whenOptionIds as string[]:[];
  return !when.length||when.some(id=>Object.values(selections).flat().includes(id));
 });
 const optionIds=Object.values(selections).flat();
 const optionTotal=optionIds.reduce((sum,id)=>{const o=options.find(x=>x.id===id);return sum+(o?optionPrice(o,configVariant):0);},0);
 const unit=(configItem?.base_price_paise??0)+(configVariant?.price_delta_paise??0)+optionTotal;
 const invalid=linkedGroups.some(g=>(selections[g.id]??[]).length<g.min_select||(g.max_select>0&&(selections[g.id]??[]).length>g.max_select));
 function pruneSelections(next:Record<string,string[]>,variant:Variant|null,itemId:string|null){
  if(!itemId)return next;const clean={...next};const chosen=Object.values(clean).flat();
  for(const g of groups.filter(group=>links.some(link=>link.item_id===itemId&&link.group_id===group.id))){
   const rule=g.rule??{};const sizes=Array.isArray(rule.variantNames)?rule.variantNames as string[]:[];
   const conditional=Array.isArray(rule.whenOptionIds)?rule.whenOptionIds as string[]:[];
   const visible=(!sizes.length||sizes.some(size=>size.toLowerCase()===(variant?.name??"").toLowerCase()))&&(!conditional.length||conditional.some(id=>chosen.includes(id)));
   if(!visible)delete clean[g.id];
  }
  return clean;
 }
 function configure(item:MenuItem){
  const vs=variants.filter(v=>v.item_id===item.id);const defaults:Record<string,string[]>={};
  for(const g of groups.filter(g=>links.some(l=>l.item_id===item.id&&l.group_id===g.id))){const opts=options.filter(o=>o.group_id===g.id&&o.is_default);if(opts.length)defaults[g.id]=g.max_select===1?[opts[0].id]:opts.map(o=>o.id);}
  setConfigItem(item);setConfigVariant(vs.find(v=>v.is_default)??vs[0]??null);setSelections(defaults);setDishNote("");setDishQty(1);
 }
 function toggle(g:Group,o:Option){
  setSelections(old=>{const a=old[g.id]??[];const exists=a.includes(o.id);let next:Record<string,string[]>;
   if(g.max_select===1)next={...old,[g.id]:exists?[]:[o.id]};
   else if(exists)next={...old,[g.id]:a.filter(id=>id!==o.id)};
   else if(g.max_select>0&&a.length>=g.max_select)return old;
   else next={...old,[g.id]:[...a,o.id]};
   return pruneSelections(next,configVariant,configItem?.id??null);
  });
 }
 function qtyOption(g:Group,o:Option,d:number){
  setSelections(old=>{const a=old[g.id]??[],count=a.filter(id=>id===o.id).length;
   if(d>0&&(count>=g.max_qty||(g.max_select>0&&a.length>=g.max_select)))return old;
   if(d<0){const index=a.indexOf(o.id);return pruneSelections({...old,[g.id]:index<0?a:a.filter((_,i)=>i!==index)},configVariant,configItem?.id??null);}
   return pruneSelections({...old,[g.id]:[...a,o.id]},configVariant,configItem?.id??null);
  });
 }
 function addConfigured(){
  if(!configItem||invalid)return;const names=optionIds.map(id=>{const o=options.find(x=>x.id===id),g=groups.find(x=>x.id===o?.group_id);return (g?.name??"Option")+": "+(o?.name??"");});
  const key=[configItem.id,configVariant?.id??"base",...optionIds.slice().sort(),dishNote.trim()].join("|");
  setCart(old=>[...old,{key,item:configItem,variant:configVariant,optionIds:[...optionIds],optionNames:names,optionTotal,quantity:dishQty,instructions:dishNote.trim()}]);setConfigItem(null);
 }
 function changeCart(key:string,d:number){setCart(old=>old.map(x=>x.key===key?{...x,quantity:Math.max(0,x.quantity+d)}:x).filter(x=>x.quantity>0));}
 const total=cart.reduce((s,x)=>s+(x.item.base_price_paise+(x.variant?.price_delta_paise??0)+x.optionTotal)*x.quantity,0);
 async function submit(){
  const s=getSupabaseBrowserClient();if(!s||!tableCode||!cart.length)return;setSaving(true);setError("");setSuccess("");
  const {data,error:e}=await s.rpc("staff_place_table_order",{p_table_code:tableCode,p_items:cart.map(x=>({menu_item_id:x.item.id,variant_id:x.variant?.id??null,quantity:x.quantity,option_ids:x.optionIds,instructions:x.instructions})),p_notes:notes.trim()});
  setSaving(false);if(e){setError(e.message);return;}const result=(data??{}) as {order_no?:number};setSuccess("Order #"+(result.order_no??"")+" sent to kitchen for Table "+tableCode+".");setCart([]);setNotes("");window.setTimeout(()=>router.push("/orders"),900);
 }
 return <main className="app-shell waiter-workspace"><PortalMobileNav/><section className="waiter-main waiter-order-builder">
  <header className="waiter-topbar"><div><span className="waiter-eyebrow">TABLE SERVICE</span><h1>Take a guest order</h1><p>Select a table, customize dishes and send the ticket to kitchen.</p></div><Link href="/waiter" className="waiter-refresh"><ArrowLeft size={15}/> Dashboard</Link></header>
  {error&&<div className="waiter-error">{error}</div>}{success&&<div className="waiter-order-success"><Check size={17}/>{success}</div>}
  <div className="waiter-order-layout">
   <section className="waiter-panel"><div className="waiter-panel-head"><div><span>STEP 1</span><h2>Choose table</h2></div><Utensils size={18}/></div>{loading?<div className="waiter-empty">Loading tables…</div>:<div className="waiter-table-picker">{tables.map(t=><button type="button" key={t.id} className={tableCode===t.code?"selected":""} onClick={()=>setTableCode(t.code)}><strong>{t.label||"Table "+t.code}</strong><small>{t.seats} seats</small></button>)}</div>}</section>
   <section className="waiter-panel"><div className="waiter-panel-head"><div><span>STEP 2</span><h2>Build the order</h2></div><span>{menu.length} dishes</span></div><label className="waiter-menu-search"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search dishes…"/></label>
    <div className="waiter-menu-picker">{filtered.map(i=><article key={i.id}><div><strong>{i.name}</strong><small>{i.description}</small><b>{rupees(i.base_price_paise)}</b></div><button type="button" onClick={()=>configure(i)} aria-label={"Customize "+i.name}>{variants.some(v=>v.item_id===i.id)||links.some(l=>l.item_id===i.id)?<SlidersHorizontal size={17}/>:<Plus size={17}/>}</button></article>)}</div>
   </section>
   <section className="waiter-panel waiter-cart-panel"><div className="waiter-panel-head"><div><span>STEP 3</span><h2>Order summary</h2></div><ShoppingBag size={18}/></div>
    {!cart.length?<div className="waiter-empty">Your order is empty. Add and customize dishes to continue.</div>:cart.map(x=><div className="waiter-cart-line" key={x.key}><div><strong>{x.item.name}{x.variant?" · "+x.variant.name:""}</strong><small>{x.optionNames.join(" · ")||"Standard"}{x.instructions?" · "+x.instructions:""}</small><small>{rupees(x.item.base_price_paise+(x.variant?.price_delta_paise??0)+x.optionTotal)} each</small></div><div className="waiter-qty"><button type="button" onClick={()=>changeCart(x.key,-1)}><Minus size={14}/></button><b>{x.quantity}</b><button type="button" onClick={()=>changeCart(x.key,1)}><Plus size={14}/></button></div><strong>{rupees((x.item.base_price_paise+(x.variant?.price_delta_paise??0)+x.optionTotal)*x.quantity)}</strong></div>)}
    <label className="waiter-notes-label">Order instructions<textarea value={notes} onChange={e=>setNotes(e.target.value)} maxLength={1000} placeholder="Serve together, guest request…"/></label><div className="waiter-cart-total"><span>Items subtotal</span><strong>{rupees(total)}</strong></div><button className="waiter-submit-order" type="button" disabled={!tableCode||!cart.length||saving||loading} onClick={()=>void submit()}>{saving?<LoaderCircle size={17} className="waiter-spin"/>:<Check size={17}/>} {saving?"Sending to kitchen…":"Send order to kitchen"}</button>
   </section>
  </div>
 </section>
 {configItem&&<div className="waiter-config-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setConfigItem(null);}}><section className="waiter-config-modal" role="dialog" aria-modal="true" aria-labelledby="waiter-config-title">
  <header><div><span>PERSONALIZE DISH</span><h2 id="waiter-config-title">{configItem.name}</h2><p>{configItem.description}</p></div><button type="button" onClick={()=>setConfigItem(null)} aria-label="Close"><X size={19}/></button></header>
  {variants.some(v=>v.item_id===configItem.id)&&<section className="waiter-config-group"><div className="waiter-config-group-title"><strong>Choose size</strong><small>Required</small></div><div className="waiter-config-options">{variants.filter(v=>v.item_id===configItem.id).map(v=><button type="button" key={v.id} className={configVariant?.id===v.id?"selected":""} onClick={()=>{setConfigVariant(v);setSelections(old=>pruneSelections(old,v,configItem.id));}}><span>{v.name}</span><b>{v.price_delta_paise?((v.price_delta_paise>0?"+":"")+rupees(v.price_delta_paise)):"Included"}</b></button>)}</div></section>}
  {linkedGroups.map(g=>{const selected=selections[g.id]??[];return <section className="waiter-config-group" key={g.id}><div className="waiter-config-group-title"><strong>{g.name}</strong><small>{g.min_select>0?"Required":"Optional"}{g.max_select>0?" · up to "+g.max_select:""}</small></div><div className="waiter-config-options">{options.filter(o=>o.group_id===g.id).map(o=>{const count=selected.filter(id=>id===o.id).length;return <div className={"waiter-config-option "+(count?"selected":"")} key={o.id}><button type="button" className="waiter-option-pick" onClick={()=>toggle(g,o)}><span>{o.name}</span><b>{optionPrice(o,configVariant)>0?"+"+rupees(optionPrice(o,configVariant)):"Included"}</b></button>{g.allow_quantity&&g.max_select!==1&&<div className="waiter-qty"><button type="button" disabled={!count} onClick={()=>qtyOption(g,o,-1)}><Minus size={12}/></button><b>{count}</b><button type="button" disabled={count>=g.max_qty} onClick={()=>qtyOption(g,o,1)}><Plus size={12}/></button></div>}</div>;})}</div>{g.min_select>selected.length&&<small className="waiter-config-validation">Choose at least {g.min_select} option(s)</small>}</section>;})}
  <label className="waiter-notes-label">Dish instructions<textarea value={dishNote} onChange={e=>setDishNote(e.target.value)} maxLength={300} placeholder="Less spicy, no onion, extra crispy…"/></label>
  <div className="waiter-config-footer"><div className="waiter-qty"><button type="button" onClick={()=>setDishQty(q=>Math.max(1,q-1))}><Minus size={14}/></button><b>{dishQty}</b><button type="button" onClick={()=>setDishQty(q=>Math.min(50,q+1))}><Plus size={14}/></button></div><strong>{rupees(unit*dishQty)}</strong><button type="button" disabled={invalid} onClick={addConfigured}>Add to order <Plus size={16}/></button></div>
 </section></div>}
 </main>;
}
