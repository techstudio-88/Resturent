"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, LoaderCircle, Minus, Plus, Search, ShoppingBag, Utensils, X } from "lucide-react";
import Link from "next/link";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { PortalMobileNav } from "@/components/portal-navigation";
import "./waiter.css";

type Member = { restaurant_id: string; role: string; name: string };
type DiningTable = { id: string; code: string; label: string; active: boolean; seats: number };
type MenuItem = { id: string; name: string; description: string; base_price_paise: number; category_id: string; available: boolean };
type CartLine = { item: MenuItem; quantity: number };

const rupees = (paise: number) => new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(paise/100);

export default function WaiterNewOrderPage() {
  const router = useRouter();
  const [member,setMember] = useState<Member|null>(null);
  const [tables,setTables] = useState<DiningTable[]>([]);
  const [menu,setMenu] = useState<MenuItem[]>([]);
  const [tableCode,setTableCode] = useState("");
  const [cart,setCart] = useState<CartLine[]>([]);
  const [search,setSearch] = useState("");
  const [notes,setNotes] = useState("");
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState("");
  const [success,setSuccess] = useState("");

  const load = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { router.replace("/login"); return; }
    setLoading(true); setError("");
    const {data:ctx,error:ctxError} = await supabase.rpc("get_my_tapmenu_context");
    const context = (ctx ?? {}) as {disabled?:boolean;memberships?:Member[]};
    const current = context.memberships?.[0];
    if (ctxError || context.disabled || !current || !["waiter","owner","manager"].includes(current.role)) {
      router.replace("/login"); return;
    }
    setMember(current);
    const [tableResult,menuResult] = await Promise.all([
      supabase.from("tables").select("id,code,label,active,seats").eq("restaurant_id",current.restaurant_id).eq("active",true).order("code"),
      supabase.from("menu_items").select("id,name,description,base_price_paise,category_id,available").eq("restaurant_id",current.restaurant_id).eq("available",true).order("sort").limit(300)
    ]);
    if (tableResult.error || menuResult.error) setError(tableResult.error?.message || menuResult.error?.message || "Unable to load table and menu.");
    setTables((tableResult.data ?? []) as DiningTable[]);
    setMenu((menuResult.data ?? []) as MenuItem[]);
    setLoading(false);
  },[router]);

  useEffect(()=>{void load();},[load]);

  const filtered = useMemo(()=>menu.filter(item=>item.name.toLowerCase().includes(search.toLowerCase()) || (item.description||"").toLowerCase().includes(search.toLowerCase())),[menu,search]);
  const total = cart.reduce((sum,line)=>sum+line.item.base_price_paise*line.quantity,0);
  const add = (item:MenuItem) => setCart(current=>{const found=current.find(line=>line.item.id===item.id);return found?current.map(line=>line.item.id===item.id?{...line,quantity:line.quantity+1}:line):[...current,{item,quantity:1}];});
  const change = (id:string,delta:number) => setCart(current=>current.map(line=>line.item.id===id?{...line,quantity:Math.max(0,line.quantity+delta)}:line).filter(line=>line.quantity>0));

  async function submit() {
    const supabase=getSupabaseBrowserClient();
    if(!supabase||!tableCode||!cart.length)return;
    setSaving(true);setError("");setSuccess("");
    const {data,error:submitError}=await supabase.rpc("staff_place_table_order",{
      p_table_code:tableCode,
      p_items:cart.map(line=>({menu_item_id:line.item.id,quantity:line.quantity,option_ids:[],instructions:""})),
      p_notes:notes.trim()
    });
    setSaving(false);
    if(submitError){setError(submitError.message);return;}
    const result=(data??{}) as {order_no?:number};
    setSuccess("Order #"+(result.order_no??"")+" sent to kitchen for Table "+tableCode+".");
    setCart([]);setNotes("");
    window.setTimeout(()=>router.push("/orders"),900);
  }

  return <main className="app-shell waiter-workspace">
    <PortalMobileNav/>
    <section className="waiter-main waiter-order-builder">
      <header className="waiter-topbar">
        <div><span className="waiter-eyebrow">TABLE SERVICE</span><h1>Take a guest order</h1><p>Select the table, add dishes and send the ticket to kitchen.</p></div>
        <Link href="/waiter" className="waiter-refresh"><ArrowLeft size={15}/> Dashboard</Link>
      </header>
      {error&&<div className="waiter-error">{error}</div>}
      {success&&<div className="waiter-order-success"><Check size={17}/>{success}</div>}
      <div className="waiter-order-layout">
        <section className="waiter-panel">
          <div className="waiter-panel-head"><div><span>STEP 1</span><h2>Choose table</h2></div><Utensils size={18}/></div>
          {loading?<div className="waiter-empty">Loading tables…</div>:<div className="waiter-table-picker">{tables.map(table=><button type="button" key={table.id} className={tableCode===table.code?"selected":""} onClick={()=>setTableCode(table.code)}><strong>{table.label||"Table "+table.code}</strong><small>{table.seats??"Dining"} seats</small></button>)}</div>}
        </section>
        <section className="waiter-panel">
          <div className="waiter-panel-head"><div><span>STEP 2</span><h2>Build the order</h2></div><span>{menu.length} dishes</span></div>
          <label className="waiter-menu-search"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search dishes…"/></label>
          <div className="waiter-menu-picker">{filtered.map(item=><article key={item.id}><div><strong>{item.name}</strong><small>{item.description}</small><b>{rupees(item.base_price_paise)}</b></div><button type="button" onClick={()=>add(item)} aria-label={"Add "+item.name}><Plus size={17}/></button></article>)}</div>
        </section>
        <section className="waiter-panel waiter-cart-panel">
          <div className="waiter-panel-head"><div><span>STEP 3</span><h2>Order summary</h2></div><ShoppingBag size={18}/></div>
          {!cart.length?<div className="waiter-empty">Your order is empty. Add dishes to continue.</div>:cart.map(line=><div className="waiter-cart-line" key={line.item.id}><div><strong>{line.item.name}</strong><small>{rupees(line.item.base_price_paise)} each</small></div><div className="waiter-qty"><button type="button" onClick={()=>change(line.item.id,-1)}><Minus size={14}/></button><b>{line.quantity}</b><button type="button" onClick={()=>change(line.item.id,1)}><Plus size={14}/></button></div><strong>{rupees(line.item.base_price_paise*line.quantity)}</strong></div>)}
          <label className="waiter-notes-label">Special instructions<textarea value={notes} onChange={e=>setNotes(e.target.value)} maxLength={1000} placeholder="Less spicy, no onion, serve together…"/></label>
          <div className="waiter-cart-total"><span>Items subtotal</span><strong>{rupees(total)}</strong></div>
          <button className="waiter-submit-order" type="button" disabled={!tableCode||!cart.length||saving||loading} onClick={()=>void submit()}>{saving?<LoaderCircle size={17} className="waiter-spin"/>:<Check size={17}/>} {saving?"Sending to kitchen…":"Send order to kitchen"}</button>
        </section>
      </div>
    </section>
  </main>;
}
