"use client";
import { Suspense,useCallback,useEffect,useMemo,useRef,useState } from "react";
import { useParams,useSearchParams } from "next/navigation";
import { Check,ChevronRight,Clock3,LoaderCircle,Minus,Plus,ShoppingBag,X } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type Option={id:string;name:string;price_paise:number;price_by_size?:Record<string,number>;available:boolean;is_default:boolean};
type Group={id:string;name:string;kind:string;min_select:number;max_select:number;options:Option[]};
type Variant={id:string;name:string;price_delta_paise:number;is_default:boolean;available:boolean};
type Item={id:string;category_id:string;name:string;description:string;base_price_paise:number;image_url:string|null;featured:boolean;prep_minutes:number;variants:Variant[];customization_groups:Group[]};
type Category={id:string;name:string;description:string;items:Item[]};
type Menu={restaurant:{slug:string;name:string;tagline:string;primary_color:string;accent_color:string;default_language:string;status?:string};settings:{ordering_enabled:boolean;payment_methods:Record<string,boolean>};categories:Category[]};
type Line={key:string;item:Item;quantity:number;variantId:string|null;optionIds:string[];instructions:string};
type Order={order_no:number;public_token:string;total_paise:number;status:string};
const money=(v:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(v/100);
const price=(o:Option,v:Variant|null)=>Number(o.price_by_size?.[v?.name.toLowerCase()??""]??o.price_paise??0);
function GuestOrderContent(){
 const params=useParams<{slug:string}>();const search=useSearchParams();const slug=String(params.slug??"");const table=(search.get("table")??"").trim().toUpperCase();
 const [menu,setMenu]=useState<Menu|null>(null);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [tableValid,setTableValid]=useState(false);const [category,setCategory]=useState("all");const [searchText,setSearchText]=useState("");
 const [cart,setCart]=useState<Line[]>([]);const [editing,setEditing]=useState<Item|null>(null);const [variantId,setVariantId]=useState("");const [options,setOptions]=useState<Record<string,string[]>>({});const [itemNote,setItemNote]=useState("");
 const [payment,setPayment]=useState("cash");const [notes,setNotes]=useState("");const [busy,setBusy]=useState(false);const submitting=useRef(false);const [order,setOrder]=useState<Order|null>(null);const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{const s=getSupabaseBrowserClient();if(!s){setError("Menu service is not configured.");setLoading(false);return;}setLoading(true);const {data,error:e}=await s.rpc("get_public_menu",{p_slug:slug});if(e||!data){setError(e?.message??"This menu is unavailable or the restaurant subscription is inactive.");setLoading(false);return;}const m=data as unknown as Menu;if(m.restaurant?.status&&m.restaurant.status!=="active"){setError(m.restaurant.status==="suspended"?"This restaurant workspace is temporarily suspended. Please contact the restaurant team.":"This restaurant workspace is not currently accepting orders. Please contact the restaurant team.");setLoading(false);return;}setMenu(m);if(table){const {data:tableResult,error:tableError}=await s.rpc("resolve_public_table",{p_slug:slug,p_table_code:table});const valid=!tableError&&(tableResult as {status?:string}|null)?.status==="ok";setTableValid(valid);if(!valid)setError("This table QR is inactive or invalid. Please ask staff for the correct QR code.");}else setTableValid(false);const methods=Object.entries(m.settings?.payment_methods??{}).filter((x)=>x[1]).map(x=>x[0]);setPayment(methods.includes("cash")?"cash":methods[0]??"cash");setLoading(false);},[slug,table]);
 useEffect(()=>{if(slug)void load();},[slug,load]);
 const shown=useMemo(()=>menu?.categories.filter(c=>category==="all"||c.id===category).map(c=>({...c,items:c.items.filter(i=>i.name.toLowerCase().includes(searchText.toLowerCase())||i.description.toLowerCase().includes(searchText.toLowerCase()))})).filter(c=>c.items.length)??[],[menu,category,searchText]);
 const count=cart.reduce((n,x)=>n+x.quantity,0);const subtotal=cart.reduce((n,x)=>n+lineTotal(x),0);
 function lineTotal(x:Line){const v=x.item.variants.find(a=>a.id===x.variantId)??null;return (x.item.base_price_paise+(v?.price_delta_paise??0)+x.optionIds.reduce((sum,id)=>{const o=x.item.customization_groups.flatMap(g=>g.options).find(a=>a.id===id);return sum+(o?price(o,v):0)},0))*x.quantity;}
 function openItem(item:Item){setEditing(item);const v=item.variants.find(a=>a.available&&a.is_default)??item.variants.find(a=>a.available);setVariantId(v?.id??"");const d:Record<string,string[]>={};for(const g of item.customization_groups??[])d[g.id]=g.options.filter(o=>o.available&&o.is_default).map(o=>o.id).slice(0,g.max_select>0?g.max_select:undefined);setOptions(d);setItemNote("");setNotice("");}
 function toggleOption(g:Group,o:Option){setOptions(old=>{const current=old[g.id]??[];if(current.includes(o.id))return {...old,[g.id]:current.filter(x=>x!==o.id)};if(g.max_select===1)return {...old,[g.id]:[o.id]};if(current.length>=(g.max_select>0?g.max_select:g.options.length))return old;return {...old,[g.id]:[...current,o.id]};});}
 function addItem(){if(!editing)return;for(const g of editing.customization_groups??[]){const n=(options[g.id]??[]).length;if(n<g.min_select||(g.max_select>0&&n>g.max_select)){setNotice("Please complete "+g.name);return;}}const ids=Object.values(options).flat();const key=JSON.stringify([editing.id,variantId||null,ids.slice().sort(),itemNote.trim()]);setCart(old=>{const exists=old.find(x=>x.key===key);return exists?old.map(x=>x.key===key?{...x,quantity:Math.min(50,x.quantity+1)}:x):[...old,{key,item:editing,quantity:1,variantId:variantId||null,optionIds:ids,instructions:itemNote.trim()}];});setEditing(null);}
 function quantity(key:string,d:number){setCart(old=>old.map(x=>x.key===key?{...x,quantity:Math.max(0,Math.min(50,x.quantity+d))}:x).filter(x=>x.quantity>0));}
 async function placeOrder(){
  if(submitting.current||busy)return;
  if(!menu||!cart.length){setError("Add at least one item before placing your order.");return;}
  if(!menu.settings?.ordering_enabled){setError("Online ordering is currently paused.");return;}
  if(!table||!tableValid){setError("Please scan the active QR code on your dining table to place an order.");return;}
  const availableMethods=Object.entries(menu.settings?.payment_methods??{}).filter((entry)=>entry[1]).map(([method])=>method);
  if(!availableMethods.includes(payment)){setError("Please select an available payment method.");return;}
  const s=getSupabaseBrowserClient();if(!s){setError("Ordering service is unavailable. Please try again.");return;}
  submitting.current=true;setBusy(true);setError("");
  try{
   let key="";
   try{key=localStorage.getItem("tapmenu_order_key:"+slug+":"+table)??"";if(!key){key=crypto.randomUUID();localStorage.setItem("tapmenu_order_key:"+slug+":"+table,key);}}
   catch{key=crypto.randomUUID();}
   const items=cart.map(x=>({menu_item_id:x.item.id,quantity:x.quantity,variant_id:x.variantId,option_ids:x.optionIds,instructions:x.instructions}));
   const {data,error:e}=await s.rpc("place_guest_order",{p_slug:slug,p_client_key:key,p_items:items,p_payment_method:payment,p_table_code:table,p_language:menu.restaurant.default_language??"en",p_notes:notes.trim(),p_coupon_code:""});
   if(e){setError(e.message);return;}
   const result=data as unknown as Order;
   if(!result?.public_token){setError("The restaurant did not confirm this order. Please refresh before trying again.");return;}
   setOrder(result);setCart([]);
   try{localStorage.setItem("tapmenu_order_key:"+slug+":"+table,crypto.randomUUID());}catch{}
  }catch{
   setError("We couldn't confirm the order because of a connection issue. Check your order status before retrying.");
  }finally{
   submitting.current=false;setBusy(false);
  }
 }
 if(loading)return <main className="guest-page"><div className="guest-loading"><span className="guest-mark">t.</span><LoaderCircle/> Loading menu…</div></main>;
 if(error&&!menu)return <main className="guest-page"><section className="guest-unavailable"><span className="guest-mark">t.</span><h1>Menu unavailable</h1><p>{error}</p><button onClick={()=>void load()}>Try again</button></section></main>;
 if(order)return <main className="guest-page"><section className="guest-success"><div className="guest-success-icon"><Check size={30}/></div><span className="guest-kicker">ORDER RECEIVED</span><h1>Thank you!</h1><p>Your order has been sent to {menu?.restaurant.name}.</p><div className="guest-order-number">#{order.order_no}</div><div className="guest-order-total">{money(order.total_paise)}</div><span className="guest-status">Status: {order.status}</span><p className="guest-small">You can follow preparation progress and leave feedback from your private order link.</p><a className="guest-track-link" href={"/track/"+order.public_token}>Track your order <ChevronRight size={15}/></a><button onClick={()=>setOrder(null)}>Back to menu</button></section></main>;
 return <main className="guest-page" style={{"--guest-primary":menu?.restaurant.primary_color||"#3c1724","--guest-accent":menu?.restaurant.accent_color||"#b98a55"} as import("react").CSSProperties}>
 <header className="guest-header"><div className="guest-brand"><span className="guest-mark">t.</span><div><strong>{menu?.restaurant.name}</strong><small>{menu?.restaurant.tagline||"ORDER FRESH. ENJOY MORE."}</small></div></div><span className="guest-table">{table?"TABLE "+table:"DIGITAL MENU"}</span></header>
 <section className="guest-hero"><span className="guest-kicker">WELCOME TO</span><h1>{menu?.restaurant.name}</h1><p>{menu?.restaurant.tagline||"Freshly prepared, just for you."}</p><div className="guest-hero-line"/></section>
 {!menu?.settings?.ordering_enabled&&<div className="guest-notice">Online ordering is paused. Please ask a team member to assist you.</div>}{!table&&<div className="guest-notice">You can browse the menu here. Scan the QR code on your dining table to place an order.</div>}{table&& !tableValid&&<div className="guest-notice">{error||"This table QR is inactive or invalid. Please ask staff for the correct QR code."}</div>}
 <div className="guest-menu-shell"><div className="guest-menu-head"><div><span className="guest-kicker">EXPLORE OUR MENU</span><h2>Made with care.</h2></div><input value={searchText} onChange={e=>setSearchText(e.target.value)} placeholder="Search dishes…" aria-label="Search menu"/></div>
 <nav className="guest-categories"><button className={category==="all"?"active":""} onClick={()=>setCategory("all")}>All items</button>{menu?.categories.map(c=><button key={c.id} className={category===c.id?"active":""} onClick={()=>setCategory(c.id)}>{c.name}</button>)}</nav>
 {shown.length===0?<div className="guest-empty">No dishes found.</div>:shown.map(c=><section className="guest-category" key={c.id}><div className="guest-category-title"><h3>{c.name}</h3><p>{c.description}</p></div><div className="guest-items">{c.items.map(item=><article className="guest-item" key={item.id}><div className="guest-item-copy">{item.featured&&<span className="guest-featured">CHEF&apos;S PICK</span>}<h4>{item.name}</h4><p>{item.description}</p><div className="guest-item-foot"><strong>{money(item.base_price_paise)}{item.variants.length>0&&<small> · from</small>}</strong><span>{item.prep_minutes>0&&<><Clock3 size={12}/>{item.prep_minutes} min</>}</span></div><button disabled={!menu?.settings?.ordering_enabled||!tableValid} onClick={()=>openItem(item)}>Add to order <Plus size={14}/></button></div>{item.image_url&&<img src={item.image_url} alt={item.name} loading="lazy"/>}</article>)}</div></section>)}
 </div>
 {cart.length>0&&<aside className="guest-cart"><div className="guest-cart-top"><div><span className="guest-kicker">YOUR ORDER</span><strong>{count} items · {money(subtotal)}</strong></div><ShoppingBag size={21}/></div><div className="guest-cart-lines">{cart.map(x=><div className="guest-cart-line" key={x.key}><div><strong>{x.item.name}</strong><small>{x.variantId?x.item.variants.find(v=>v.id===x.variantId)?.name:""}{x.optionIds.length?" · "+x.optionIds.length+" add-ons":""}</small><b>{money(lineTotal(x))}</b></div><div className="guest-qty"><button onClick={()=>quantity(x.key,-1)}><Minus size={13}/></button><span>{x.quantity}</span><button onClick={()=>quantity(x.key,1)}><Plus size={13}/></button></div></div>)}</div>
 <label className="guest-label">Special instructions<textarea value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Allergies or requests for the kitchen…"/></label><div className="guest-payment"><span>PAYMENT</span>{Object.entries(menu?.settings?.payment_methods??{}).filter(x=>x[1]).map(([k])=><label key={k}><input type="radio" name="payment" checked={payment===k} onChange={()=>setPayment(k)}/>{k.toUpperCase()}</label>)}</div>
 {error&&<div className="guest-error">{error}</div>}<div className="guest-checkout-row"><div><small>Subtotal · taxes/fees if applicable added by restaurant</small><strong>{money(subtotal)}</strong></div><button disabled={busy||!menu?.settings?.ordering_enabled||!tableValid} onClick={()=>void placeOrder()}>{busy?<LoaderCircle size={17}/>:<>Place order <ChevronRight size={16}/></>}</button></div></aside>}
 {editing&&<div className="guest-modal-backdrop" onClick={()=>setEditing(null)}><section className="guest-modal" onClick={e=>e.stopPropagation()}><div className="guest-modal-head"><div><span className="guest-kicker">CUSTOMISE ITEM</span><h2>{editing.name}</h2></div><button onClick={()=>setEditing(null)}><X size={18}/></button></div><p className="guest-modal-desc">{editing.description}</p>
 {editing.variants.filter(v=>v.available).length>0&&<div className="guest-choice-group"><h3>Choose a size</h3>{editing.variants.filter(v=>v.available).map(v=><label key={v.id}><input type="radio" name="variant" checked={variantId===v.id} onChange={()=>setVariantId(v.id)}/><span>{v.name}</span><b>{v.price_delta_paise>=0?"+":""}{money(v.price_delta_paise)}</b></label>)}</div>}
 {editing.customization_groups.map(g=><div className="guest-choice-group" key={g.id}><h3>{g.name} <small>{g.min_select>0?"Choose at least "+g.min_select:"Optional"}</small></h3>{g.options.filter(o=>o.available).map(o=><label key={o.id}><input type={g.max_select===1?"radio":"checkbox"} name={g.id} checked={(options[g.id]??[]).includes(o.id)} onChange={()=>toggleOption(g,o)}/><span>{o.name}</span><b>{price(o,editing.variants.find(v=>v.id===variantId)??null)>0?"+"+money(price(o,editing.variants.find(v=>v.id===variantId)??null)):"Included"}</b></label>)}</div>)}
 <label className="guest-label">Kitchen note<input value={itemNote} onChange={e=>setItemNote(e.target.value)} placeholder="e.g. Less spicy"/></label>{notice&&<div className="guest-error">{notice}</div>}<button className="guest-modal-add" onClick={addItem}>Add item to order <Plus size={15}/></button></section></div>}
 <footer className="guest-footer"><span>Powered by <b>tapmenu.</b></span><span>Fresh food. Seamless service.</span></footer>
 </main>;
}

export default function GuestOrderPage(){
 return <Suspense fallback={<main className="guest-page"><div className="guest-loading">Loading TapMenu menu…</div></main>}><GuestOrderContent/></Suspense>;
}
