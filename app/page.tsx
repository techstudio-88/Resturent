"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { motion } from "framer-motion";
import { Activity, ArrowDownRight, ArrowUpRight, Bell, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, ClipboardList, Clock3, Command, CreditCard, Download, Flame, LayoutDashboard, LifeBuoy, Menu, MoreHorizontal, Package, Plus, QrCode, Search, Settings2, ShieldCheck, ShoppingBag, Sparkles, UtensilsCrossed, Users, WalletCards, X } from "lucide-react";

const nav = [
  { label: "Workspace", items: [{ name: "Overview", icon: LayoutDashboard }, { name: "Live orders", icon: ClipboardList, count: "8" }, { name: "Kitchen display", icon: Flame }, { name: "Floor & tables", icon: QrCode }] },
  { label: "Manage", items: [{ name: "Menu & catalog", icon: UtensilsCrossed }, { name: "Customers", icon: Users }, { name: "Inventory", icon: Package }, { name: "Payments", icon: WalletCards }] },
  { label: "Business", items: [{ name: "Analytics", icon: Activity }, { name: "Team & access", icon: ShieldCheck }, { name: "Settings", icon: Settings2 }] },
];
const orders = [
  { id: "#TM-2048", guest: "Aarav Mehta", table: "Table 08", items: "2 items · Paneer Tikka, Lime Soda", amount: "₹648", time: "2 min ago", status: "Preparing", tone: "amber" },
  { id: "#TM-2047", guest: "Diya Sharma", table: "Table 12", items: "3 items · Margherita, Garlic Bread", amount: "₹890", time: "5 min ago", status: "New order", tone: "rose" },
  { id: "#TM-2046", guest: "Kabir Singh", table: "Table 03", items: "1 item · Classic Veg Burger", amount: "₹320", time: "8 min ago", status: "Ready", tone: "green" },
  { id: "#TM-2045", guest: "Anaya Kapoor", table: "Takeaway", items: "4 items · Family meal combo", amount: "₹1,240", time: "11 min ago", status: "Preparing", tone: "amber" },
];
const revenue = [34, 48, 39, 62, 53, 73, 58, 68, 49, 78, 64, 88, 72, 95, 77, 83, 69, 100, 82, 91, 74, 86, 67, 96];

function money(value: string) { return value; }

export default function DashboardPage() {
  const router = useRouter();
  const [authReady, setAuthReady] = useState(false);
  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { router.replace("/login"); return; }
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) router.replace("/login");
      else setAuthReady(true);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) router.replace("/login");
      else setAuthReady(true);
    });
    return () => subscription.unsubscribe();
  }, [router]);
  const [active, setActive] = useState("Overview");
  const [range, setRange] = useState("Today");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notice, setNotice] = useState(false);
  const greeting = useMemo(() => new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long" }).format(new Date()), []);
  if (!authReady) return <main className="auth-loading"><div className="auth-loading-mark">t.</div><span>Opening your workspace…</span></main>;
  return <main className="app-shell">
    <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
      <div className="brand-row"><div className="brand-mark"><UtensilsCrossed size={19}/></div><div><div className="brand-name">tapmenu<span>.</span></div><div className="brand-caption">RESTAURANT OS</div></div><button className="icon-btn mobile-close" onClick={()=>setMobileOpen(false)} aria-label="Close menu"><X size={18}/></button></div>
      <button className="workspace-switch"><div className="restaurant-avatar">S</div><div className="workspace-copy"><strong>Slate & Saffron</strong><span>Premium workspace</span></div><ChevronDown size={15}/></button>
      <div className="nav-scroll">{nav.map((group)=><section className="nav-group" key={group.label}><p className="nav-label">{group.label}</p>{group.items.map((item)=>{const Icon=item.icon;return <button key={item.name} onClick={()=>{setActive(item.name);setMobileOpen(false)}} className={`nav-item ${active===item.name?"active":""}`}><Icon size={17} strokeWidth={1.8}/><span>{item.name}</span>{item.count&&<i>{item.count}</i>}</button>})}</section>)}</div>
      <div className="sidebar-bottom"><div className="plan-card"><div className="plan-icon"><Sparkles size={15}/></div><div><strong>Growth plan</strong><span>14 days left in trial</span></div><button aria-label="Plan details"><ChevronRight size={15}/></button><div className="plan-progress"><span/></div></div><button className="profile-row"><div className="profile-avatar">YG</div><div className="profile-copy"><strong>Workspace owner</strong><span>Owner account</span></div><MoreHorizontal size={18}/></button></div>
    </aside>
    {mobileOpen&&<button className="mobile-scrim" onClick={()=>setMobileOpen(false)} aria-label="Close navigation"/>}
    <section className="main-area">
      <header className="topbar"><div className="topbar-left"><button className="icon-btn mobile-menu" onClick={()=>setMobileOpen(true)} aria-label="Open menu"><Menu size={19}/></button><div className="breadcrumb">Workspace <ChevronRight size={14}/> <strong>{active}</strong></div></div><div className="topbar-actions"><div className="search-box"><Search size={16}/><span>Search anything...</span><kbd>⌘ K</kbd></div><button className="icon-btn notification-btn" onClick={()=>setNotice(!notice)} aria-label="Notifications"><Bell size={18}/><i/></button><div className="top-divider"/><div className="top-avatar">YG</div></div></header>
      {notice&&<div className="notice-pop"><strong>You’re all caught up</strong><span>New order alerts will appear here.</span></div>}
      <div className="content-wrap"><div className="page-heading"><div><div className="eyebrow"><span className="live-dot"/> LIVE WORKSPACE <span className="eyebrow-sep">/</span> {greeting}</div><h1>Good evening<span>,</span> let’s grow.</h1><p>Here’s what’s happening at your restaurant today.</p></div><div className="heading-actions"><button className="secondary-btn"><Download size={15}/> Export report</button><button className="primary-btn"><Plus size={17}/> Create order</button></div></div>
      <div className="hero-strip"><div className="hero-copy"><div className="hero-kicker"><Sparkles size={13}/> YOUR DAILY BRIEFING</div><h2>Your service is looking <em>strong.</em></h2><p>Orders are flowing smoothly. You’re up <b>12.8%</b> in revenue compared to yesterday.</p></div><div className="hero-stats"><div><span>Service health</span><strong><i className="health-dot"/> Excellent</strong></div><div><span>Avg. prep time</span><strong>14 <small>min</small></strong></div><div><span>Guest satisfaction</span><strong>4.9 <small>/ 5</small></strong></div></div><div className="hero-orb orb-one"/><div className="hero-orb orb-two"/></div>
      <div className="section-row"><div><h3>Today at a glance</h3><p>Your restaurant’s key performance indicators</p></div><button className="date-select"><CalendarDays size={15}/>{range}<ChevronDown size={14}/></button></div>
      <div className="metric-grid">{[{label:"Gross revenue",value:"₹48,290",change:"+12.8%",up:true,icon:WalletCards,foot:"vs. yesterday",color:"violet"},{label:"Total orders",value:"186",change:"+8.4%",up:true,icon:ShoppingBag,foot:"vs. yesterday",color:"orange"},{label:"Average order value",value:"₹259.62",change:"+3.2%",up:true,icon:CreditCard,foot:"vs. yesterday",color:"blue"},{label:"Table occupancy",value:"78%",change:"−2.1%",up:false,icon:Users,foot:"vs. yesterday",color:"green"}].map((m,i)=>{const Icon=m.icon;return <motion.article initial={{opacity:0,y:14}} animate={{opacity:1,y:0}} transition={{delay:i*.07,duration:.4}} className="metric-card" key={m.label}><div className="metric-top"><span>{m.label}</span><div className={`metric-icon ${m.color}`}><Icon size={17}/></div></div><div className="metric-value">{m.value}</div><div className="metric-bottom"><span className={`trend ${m.up?"positive":"negative"}`}>{m.up?<ArrowUpRight size={14}/>:<ArrowDownRight size={14}/>} {m.change}</span><span>{m.foot}</span></div><div className={`metric-spark ${m.color}`}><span style={{height:`${48+i*7}%`}}/><span style={{height:`${68-i*4}%`}}/><span style={{height:`${56+i*6}%`}}/><span style={{height:`${82-i*5}%`}}/><span style={{height:`${63+i*3}%`}}/><span style={{height:`${92-i*4}%`}}/></div></motion.article>})}</div>
      <div className="dashboard-grid"><section className="panel revenue-panel"><div className="panel-head"><div><h3>Revenue overview</h3><p>Track your earnings throughout the day</p></div><button className="subtle-select">Today <ChevronDown size={13}/></button></div><div className="chart-summary"><strong>₹48,290</strong><span className="trend positive"><ArrowUpRight size={14}/> 12.8%</span><small>vs. previous day</small></div><div className="chart-area"><div className="chart-y"><span>₹10k</span><span>₹7.5k</span><span>₹5k</span><span>₹2.5k</span><span>₹0</span></div><div className="chart-main"><div className="chart-gridlines"><i/><i/><i/><i/><i/></div><svg viewBox="0 0 720 190" preserveAspectRatio="none" className="revenue-chart"><defs><linearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#a62d49" stopOpacity=".22"/><stop offset="100%" stopColor="#a62d49" stopOpacity="0"/></linearGradient></defs><path d={`M ${revenue.map((v,i)=>`${i*31.3},${180-v*1.55}`).join(" L ")} L 720 190 L 0 190 Z`} fill="url(#chartFill)"/><polyline points={revenue.map((v,i)=>`${i*31.3},${180-v*1.55}`).join(" ")} fill="none" stroke="#a62d49" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/></svg><div className="chart-x"><span>9 AM</span><span>11 AM</span><span>1 PM</span><span>3 PM</span><span>5 PM</span><span>7 PM</span><span>9 PM</span></div></div></div></section>
      <section className="panel channel-panel"><div className="panel-head"><div><h3>Order channels</h3><p>Where your guests order from</p></div><button className="more-btn"><MoreHorizontal size={18}/></button></div><div className="donut-wrap"><div className="donut"><div><strong>186</strong><span>Total orders</span></div></div></div><div className="channel-legend"><div><i className="legend-dot qr"/><span>QR dine-in</span><strong>112 <small>60%</small></strong></div><div><i className="legend-dot takeaway"/><span>Takeaway</span><strong>48 <small>26%</small></strong></div><div><i className="legend-dot online"/><span>Online</span><strong>26 <small>14%</small></strong></div></div></section></div>
      <section className="panel orders-panel"><div className="panel-head"><div><h3>Live order activity <span className="live-pill"><i/> LIVE</span></h3><p>Stay on top of every guest order</p></div><button className="view-all" onClick={()=>setActive("Live orders")}>View all orders <ChevronRight size={15}/></button></div><div className="orders-table"><div className="order-row order-header"><span>ORDER</span><span>GUEST</span><span>ITEMS</span><span>AMOUNT</span><span>STATUS</span><span>TIME</span><span/></div>{orders.map((o)=> <div className="order-row" key={o.id}><strong className="order-id">{o.id}</strong><span className="guest-name">{o.guest}<small>{o.table}</small></span><span className="order-items">{o.items}</span><strong className="order-amount">{money(o.amount)}</strong><span><i className={`status-pill ${o.tone}`}>{o.status}</i></span><span className="order-time"><Clock3 size={13}/>{o.time}</span><button className="row-more" aria-label={`More options for ${o.id}`}><MoreHorizontal size={17}/></button></div>)}</div></section>
      <footer className="footer"><span>© 2026 TapMenu Technologies</span><span><LifeBuoy size={13}/> Help centre <span className="footer-dot">·</span> <CircleHelp size={13}/> Documentation</span><span>Made for better hospitality <span className="footer-heart">✦</span></span></footer>
      </div>
    </section>
  </main>;
}
