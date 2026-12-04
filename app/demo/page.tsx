"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, ChefHat, Minus, Plus, ShoppingBag, Sparkles, Utensils, X } from "lucide-react";

const categories=["All","Small plates","Mains","Desserts","Drinks"];
const dishes=[
 {id:1,name:"Garden harvest bowl",desc:"Baby greens, avocado, roasted seeds & citrus dressing",price:249,emoji:"🥗",tag:"Bestseller",category:"Small plates",tone:"leaf"},
 {id:2,name:"Creamy pesto pasta",desc:"Fresh basil pesto, parmesan & toasted herbs",price:329,emoji:"🍝",tag:"Chef's pick",category:"Mains",tone:"pasta"},
 {id:3,name:"Smoky paneer tikka",desc:"Chargrilled paneer, mint yoghurt & pickled onion",price:289,emoji:"🧀",tag:"Popular",category:"Small plates",tone:"paneer"},
 {id:4,name:"Mango cheesecake",desc:"Silky cream cheese, seasonal mango compote",price:199,emoji:"🍰",tag:"Sweet finish",category:"Desserts",tone:"cake"},
 {id:5,name:"Rose & lime cooler",desc:"Fresh lime, rose, mint & sparkling water",price:149,emoji:"🍹",tag:"Refreshing",category:"Drinks",tone:"drink"},
 {id:6,name:"Truffle mushroom rice",desc:"Slow-roasted mushrooms, herbs & fragrant rice",price:359,emoji:"🍚",tag:"New",category:"Mains",tone:"rice"}
];
type Cart=Record<number,number>;
const money=(value:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(value);

export default function DemoPage(){
 const [cart,setCart]=useState<Cart>({});
 const [category,setCategory]=useState("All");
 const [cartOpen,setCartOpen]=useState(false);
 const [table,setTable]=useState("04");
 const [previewDone,setPreviewDone]=useState(false);
 const reduced=useReducedMotion();
 const visible=useMemo(()=>dishes.filter(d=>category==="All"||d.category===category),[category]);
 const count=Object.values(cart).reduce((sum,n)=>sum+n,0);
 const total=dishes.reduce((sum,d)=>sum+d.price*(cart[d.id]||0),0);
 const update=(id:number,delta:number)=>setCart(current=>({...current,[id]:Math.max(0,(current[id]||0)+delta)}));
 return <main className="tm-demo-page">
  <header><Link href="/" className="tm-logo"><span className="tm-logo-mark"><Utensils size={18}/></span>tapmenu<span className="tm-dot">.</span></Link><Link href="/" className="tm-demo-back"><ArrowLeft size={15}/> Back to overview</Link></header>
  <div className="tm-demo-notice"><span className="tm-demo-preview-dot"/> INTERACTIVE RESTAURANT PREVIEW <span>Sample restaurant · Nothing is sent to a live kitchen</span></div>
  <section className="tm-demo-restaurant">
   <div className="tm-demo-restaurant-cover"><div className="tm-demo-cover-orb"/><span>✦ THE GARDEN TABLE</span><h1>Good food.<br/><em>Good moments.</em></h1><p>Fresh ingredients · Thoughtful plates · Warm hospitality</p><div className="tm-demo-cover-bottom"><span>★★★★★ <small>Guest favourite</small></span><span>OPEN TODAY · 11 AM — 10 PM</span></div></div>
   <div className="tm-demo-meta"><span>● Open now · Sample menu</span><span><ChefHat size={14}/> Made with care</span></div>
   <div className="tm-demo-menu-head"><div><small>THE MENU</small><h2>Something lovely<br/>for every craving.</h2></div><span>{dishes.length} curated picks</span></div>
   <div className="tm-demo-category-row" role="tablist" aria-label="Menu categories">{categories.map(item=><button key={item} role="tab" aria-selected={category===item} className={category===item?"active":""} onClick={()=>setCategory(item)}>{item}</button>)}</div>
   <motion.div layout className="tm-demo-dishes">{visible.map((d,index)=><motion.article layout key={d.id} className="tm-demo-item tm-demo-item-3d" initial={reduced?false:{opacity:0,y:18,rotateX:-8}} animate={{opacity:1,y:0,rotateX:0}} exit={{opacity:0,y:-10}} transition={{duration:.38,delay:reduced?0:index*.045}} whileHover={reduced?{}:{y:-7,rotateX:3,rotateY:-2,scale:1.012,transition:{duration:.22}}}>
    <div className={"tm-demo-item-art "+d.tone}><span>{d.emoji}</span><i>✦</i></div><div className="tm-demo-item-copy"><small>{d.tag}</small><h3>{d.name}</h3><p>{d.desc}</p><b>{money(d.price)}</b></div><div className="tm-demo-item-action">{cart[d.id]?<><button aria-label={"Remove one "+d.name} onClick={()=>update(d.id,-1)}><Minus size={14}/></button><b>{cart[d.id]}</b><button aria-label={"Add one "+d.name} onClick={()=>update(d.id,1)}><Plus size={14}/></button></>:<button aria-label={"Add "+d.name} onClick={()=>update(d.id,1)}><Plus size={17}/></button>}</div>
   </motion.article>)}</motion.div>
  </section>
  <footer className="tm-demo-footer">Powered by <b>tapmenu.</b> <Link href="/signup">Create your restaurant workspace <ArrowRight size={14}/></Link></footer>
  <AnimatePresence>{count>0&&<motion.div className="tm-demo-cart" initial={{y:40,opacity:0}} animate={{y:0,opacity:1}} exit={{y:40,opacity:0}}><div><small><ShoppingBag size={13}/> {count} item{count===1?"":"s"} in your bag</small><b>{money(total)}</b></div><button onClick={()=>{setCartOpen(true);setPreviewDone(false);}}>Review order <ArrowRight size={16}/></button></motion.div>}</AnimatePresence>
  <AnimatePresence>{cartOpen&&<motion.div className="tm-demo-modal-backdrop" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} onClick={()=>setCartOpen(false)}><motion.section className="tm-demo-order-modal" initial={{y:35,scale:.97}} animate={{y:0,scale:1}} exit={{y:25,scale:.98}} onClick={e=>e.stopPropagation()}><header><div><small>YOUR SAMPLE ORDER</small><h2>Ready when you are.</h2></div><button aria-label="Close order preview" onClick={()=>setCartOpen(false)}><X size={18}/></button></header>
   {previewDone?<div className="tm-demo-preview-success"><span><Check size={24}/></span><h3>That’s the guest journey.</h3><p>This was a safe preview. No order was sent to a restaurant or kitchen.</p><button onClick={()=>{setCart({});setCartOpen(false);}}>Back to menu</button></div>:<>
    <div className="tm-demo-order-lines">{dishes.filter(d=>cart[d.id]>0).map(d=><div key={d.id}><span>{cart[d.id]} × {d.name}</span><b>{money(d.price*cart[d.id])}</b></div>)}</div>
    <label className="tm-demo-table-select">Sample table<select value={table} onChange={e=>setTable(e.target.value)}><option value="01">Table 01</option><option value="02">Table 02</option><option value="04">Table 04</option><option value="07">Table 07</option></select></label>
    <div className="tm-demo-order-total"><span>Sample total</span><b>{money(total)}</b></div><button className="tm-demo-place-order" onClick={()=>setPreviewDone(true)}>Preview guest confirmation <ArrowRight size={16}/></button><p className="tm-demo-safe-note">Preview only · No payment, customer data or live order is collected.</p>
   </>}</motion.section></motion.div>}</AnimatePresence>
  <div className="tm-demo-cta"><span>Want this experience for your restaurant?</span><Link href="/signup">Start 3-day trial <ArrowRight size={15}/></Link></div>
 </main>;
}
