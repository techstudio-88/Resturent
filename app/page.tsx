"use client";

import Link from "next/link";
import { motion, useReducedMotion, type Variants } from "framer-motion";
import { ArrowRight, ArrowUpRight, BarChart3, Check, ChefHat, ChevronRight, Clock3, LayoutDashboard, Menu, QrCode, ShieldCheck , Sparkles, Utensils, WalletCards, Wifi, X, Zap } from "lucide-react";
import { useState } from "react";

const rise: Variants = { hidden: { opacity: 0, y: 28 }, show: { opacity: 1, y: 0, transition: { duration: .7, ease: "easeOut" } } };
const stagger: Variants = { hidden: {}, show: { transition: { staggerChildren: .12 } } };
const support = [{ label: "97622 01665", href: "https://wa.me/919762201665" }, { label: "88599 85492", href: "https://wa.me/918859985492" }];

export default function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const reduceMotion = useReducedMotion();
  return <main className="tm-landing">
    <div className="tm-noise" aria-hidden="true"/>
    <header className="tm-nav">
      <Link href="/" className="tm-logo"><span className="tm-logo-mark"><Utensils size={19}/></span><span>tapmenu<span className="tm-dot">.</span></span></Link>
      <nav className={menuOpen ? "tm-nav-links is-open" : "tm-nav-links"}>
        <a href="#platform" onClick={()=>setMenuOpen(false)}>Platform</a><a href="#how" onClick={()=>setMenuOpen(false)}>How it works</a><a href="#plans" onClick={()=>setMenuOpen(false)}>Plans</a><a href="#support" onClick={()=>setMenuOpen(false)}>Support</a>
      </nav>
      <div className="tm-nav-actions"><Link href="/login" className="tm-login">Sign in</Link><Link href="/signup" className="tm-nav-cta">Start 3-day trial <ArrowUpRight size={15}/></Link></div>
      <button className="tm-menu-toggle" aria-label="Toggle menu" onClick={()=>setMenuOpen(v=>!v)}>{menuOpen?<X/>:<Menu/>}</button>
    </header>

    <section className="tm-hero">
      <div className="tm-hero-glow tm-glow-one"/><div className="tm-hero-glow tm-glow-two"/>
      <div className="tm-hero-grid">
        <motion.div className="tm-hero-copy" initial="hidden" animate="show" variants={stagger}>
          <motion.div variants={rise} className="tm-kicker"><span className="tm-kicker-pulse"/> THE RESTAURANT OPERATING SYSTEM <span className="tm-kicker-line"/></motion.div>
          <motion.h1 variants={rise}>A better way to<br/><em>run your restaurant.</em></motion.h1>
          <motion.p variants={rise} className="tm-hero-sub">From the first QR scan to the final kitchen ticket. Bring orders, tables, menus, staff and business insights together in one beautifully connected workspace.</motion.p>
          <motion.div variants={rise} className="tm-hero-buttons"><Link href="/signup" className="tm-primary-btn">Start your free 3-day trial <ArrowRight size={17}/></Link><Link href="/demo" className="tm-play-btn"><span className="tm-play-icon">▶</span> Explore live demo</Link></motion.div>
          <motion.div variants={rise} className="tm-trust-row"><span><Check size={14}/> No card required to explore</span><span><ShieldCheck size={14}/> Secure restaurant workspaces</span></motion.div>
        </motion.div>
        <motion.div className="tm-hero-visual" initial={reduceMotion?"show":"hidden"} animate="show" variants={rise}>
          <div className="tm-orbit tm-orbit-a"/><div className="tm-orbit tm-orbit-b"/>
          <motion.div className="tm-float-tag tm-tag-orders" animate={reduceMotion?{}:{y:[0,-9,0],rotate:[0,-2,0]}} transition={{duration:5,repeat:Infinity,ease:"easeInOut"}}><span className="tm-tag-icon rose"><QrCode size={17}/></span><span><b>QR ordering</b><small>Scan · Browse · Order</small></span><i>↗</i></motion.div>
          <motion.div className="tm-float-tag tm-tag-kitchen" animate={reduceMotion?{}:{y:[0,8,0]}} transition={{duration:4.4,repeat:Infinity,ease:"easeInOut"}}><span className="tm-tag-icon gold"><ChefHat size={18}/></span><span><b>Kitchen live</b><small>Tickets in sync</small></span><span className="tm-live-dot"/></motion.div>
          <div className="tm-dashboard-card">
            <div className="tm-dash-top"><div><span className="tm-mini-brand">tapmenu<span>.</span></span><small>RESTAURANT OVERVIEW</small></div><span className="tm-live-badge"><i/> LIVE WORKSPACE</span></div>
            <div className="tm-dash-greeting"><div><small>GOOD EVENING 👋</small><h3>Your restaurant,<br/>in perfect rhythm.</h3></div><div className="tm-dash-avatar">R</div></div>
            <div className="tm-metric-grid"><div className="tm-metric"><span>Today&apos;s orders</span><b>128</b><small className="up">↗ 18.4%</small><div className="tm-spark"><i/><i/><i/><i/><i/><i/><i/></div></div><div className="tm-metric"><span>Revenue today</span><b>₹24,850</b><small className="up">↗ 12.8%</small><div className="tm-spark second"><i/><i/><i/><i/><i/><i/><i/></div></div></div>
            <div className="tm-dash-bottom"><div className="tm-order-head"><b>Live order flow</b><small>VIEW ALL →</small></div>{[{n:"#1048",name:"Paneer tikka · Table 04",status:"Preparing",tone:"amber"},{n:"#1047",name:"Masala dosa · Table 02",status:"Ready",tone:"green"},{n:"#1046",name:"Veg thali · Takeaway",status:"New",tone:"rose"}].map(o=><div className="tm-order-line" key={o.n}><b>{o.n}</b><span>{o.name}</span><i className={o.tone}>{o.status}</i></div>)}</div>
          </div>
          <motion.div className="tm-float-mini" animate={reduceMotion?{}:{y:[0,-7,0],rotate:[0,3,0]}} transition={{duration:5.5,repeat:Infinity}}><span>✦</span><b>Everything<br/>connected</b></motion.div>
        </motion.div>
      </div>
      <div className="tm-hero-foot"><span>BUILT FOR THE WAY RESTAURANTS WORK</span><div><span>QR MENU</span><i/> <span>LIVE ORDERS</span><i/> <span>KITCHEN</span><i/> <span>INSIGHTS</span></div></div>
    </section>

    <section className="tm-platform" id="platform">
      <div className="tm-section-heading"><span className="tm-eyebrow">ONE PLATFORM. EVERY SERVICE.</span><h2>Less juggling.<br/><em>More hospitality.</em></h2><p>TapMenu connects the moving parts of your restaurant, so your team can focus on the guest—not the paperwork.</p></div>
      <motion.div className="tm-feature-grid" variants={stagger} initial="hidden" whileInView="show" viewport={{once:true,amount:.18}}>
        {[{icon:QrCode,title:"QR menus & ordering",desc:"Branded digital menus, table-linked QR codes and a smoother guest ordering journey.",tone:"pink",n:"01"},{icon:Clock3,title:"Live order management",desc:"Track every order from placement to serving with one clear operational view.",tone:"gold",n:"02"},{icon:ChefHat,title:"Kitchen display system",desc:"Keep the kitchen and service team aligned with real-time ticket updates.",tone:"green",n:"03"},{icon:LayoutDashboard,title:"Restaurant workspace",desc:"Manage menus, tables, team, customers and day-to-day operations in one place.",tone:"wine",n:"04"},{icon:BarChart3,title:"Business insights",desc:"Understand order trends, sales activity and the health of your operations.",tone:"blue",n:"05"},{icon:ShieldCheck,title:"Multi-tenant by design",desc:"Separate restaurant workspaces with role-aware access and platform oversight.",tone:"dark",n:"06"}].map(f=><motion.article variants={rise} className="tm-feature-card" key={f.n}><div className="tm-feature-top"><span className={"tm-feature-icon "+f.tone}><f.icon size={21}/></span><small>{f.n}</small></div><h3>{f.title}</h3><p>{f.desc}</p><span className="tm-feature-arrow"><ArrowUpRight size={17}/></span></motion.article>)}
      </motion.div>
    </section>

    <section className="tm-showcase" id="how"><div className="tm-showcase-inner"><div className="tm-showcase-copy"><span className="tm-eyebrow">A FLOW THAT JUST MAKES SENSE</span><h2>From scan to serve,<br/><em>beautifully connected.</em></h2><p>Guests scan a table QR code, explore your menu and place an order. Your team sees it instantly. The kitchen gets the ticket. You stay in control.</p><div className="tm-flow-list"><div><span>01</span><b>Guest scans the QR</b><small>Opens your restaurant&apos;s digital menu</small></div><div><span>02</span><b>Order reaches your team</b><small>Live order updates across the workspace</small></div><div><span>03</span><b>Kitchen prepares & serves</b><small>Clear tickets and status visibility</small></div></div><Link href="/demo" className="tm-text-link">See how the demo works <ArrowRight size={16}/></Link></div>
      <div className="tm-phone-stage"><div className="tm-phone-glow"/><div className="tm-phone"><div className="tm-phone-notch"/><div className="tm-phone-screen"><div className="tm-phone-cover"><span>THE GARDEN TABLE</span><b>Good food.<br/>Good moments.</b><small>FRESH · LOCAL · DELICIOUS</small></div><div className="tm-phone-body"><div className="tm-phone-welcome"><b>Explore our menu</b><small>Made fresh, just for you</small></div><div className="tm-food-card"><div className="tm-food-art art-one">🥗</div><span><b>Garden harvest bowl</b><small>Fresh greens · Avocado</small><strong>₹249</strong></span><button>+</button></div><div className="tm-food-card"><div className="tm-food-art art-two">🍝</div><span><b>Creamy pesto pasta</b><small>Herbs · Parmesan</small><strong>₹329</strong></span><button>+</button></div><div className="tm-phone-cart"><span>2 items · ₹578</span><b>View cart <ArrowRight size={13}/></b></div></div></div></div><div className="tm-scan-chip"><QrCode size={18}/><span><b>One scan.</b><small>Entire menu.</small></span></div><div className="tm-sync-chip"><Wifi size={16}/><span>Orders synced live</span><i/></div></div>
    </div></section>

    <section className="tm-demo-band tm-signin-showcase"><div><span className="tm-eyebrow">YOUR RESTAURANT, IN THREE DIMENSIONS</span><h2>One beautiful<br/><em>connected workspace.</em></h2><p>Menus, tables, live orders and your team — all together in TapMenu. Sign in to open your restaurant workspace.</p><Link href="/login" className="tm-light-btn">Sign in to TapMenu <ArrowUpRight size={16}/></Link><div className="tm-showcase-staff-note">Owners and staff have separate sign-in options.</div></div><div className="tm-demo-art tm-static-3d-art" aria-label="3D-style TapMenu workspace preview"><div className="tm-demo-ring"/><div className="tm-demo-screen"><div className="tm-demo-screen-top"><span>TAPMENU · LIVE WORKSPACE</span><i>•••</i></div><div className="tm-demo-food">🍽️</div><h3>Every service,<br/>in sync.</h3><div className="tm-demo-pills"><span>Menu</span><span>Orders</span><span>Tables</span></div><div className="tm-demo-dish"><span>✓</span><div><b>Kitchen & floor</b><small>Connected in real time</small></div><strong>LIVE</strong></div></div><div className="tm-demo-sticker"><Sparkles size={17}/> Made for hospitality</div></div></section>

    <section className="tm-plans" id="plans"><div className="tm-section-heading centered"><span className="tm-eyebrow">START SIMPLE. GROW WITH CONFIDENCE.</span><h2>Try the experience.<br/><em>Then make it yours.</em></h2><p>Start with a 3-day trial. Explore the workspace and choose a plan when you are ready.</p></div><div className="tm-trial-card"><div className="tm-trial-left"><span className="tm-trial-pill"><Zap size={13}/> YOUR FIRST 3 DAYS</span><h3>Everything starts<br/>with a <em>free trial.</em></h3><p>Set up your restaurant, explore the tools and see how TapMenu fits your service flow.</p><div className="tm-trial-checks"><span><Check/> 3-day trial for new accounts</span><span><Check/> No automatic paid activation</span><span><Check/> Human-reviewed plan activation</span></div></div><div className="tm-trial-right"><span className="tm-trial-number">03<small>DAYS</small></span><span className="tm-trial-caption">TO EXPLORE TAPMENU</span><Link href="/signup" className="tm-primary-btn">Start free trial <ArrowRight size={16}/></Link><Link href="/pricing" className="tm-plan-link">Compare available plans <ChevronRight size={15}/></Link></div></div></section>

    <section className="tm-owner-cta"><div className="tm-owner-icon"><WalletCards size={24}/></div><div><span className="tm-eyebrow">FOR RESTAURANT OWNERS</span><h2>Your restaurant.<br/><em>Your own workspace.</em></h2><p>Create your restaurant, invite your team and manage daily operations from one secure portal.</p></div><div className="tm-owner-actions"><Link href="/signup" className="tm-primary-btn">Create restaurant workspace <ArrowRight size={16}/></Link><Link href="/login" className="tm-outline-btn">Open owner portal</Link></div></section>

    <section className="tm-support" id="support"><div><span className="tm-eyebrow">REAL PEOPLE. HERE TO HELP.</span><h2>Need a hand?<br/><em>Talk to our team.</em></h2><p>Questions about setup, plans or getting started? Reach TapMenu support on WhatsApp.</p></div><div className="tm-support-list">{support.map(s=><a key={s.label} href={s.href} target="_blank" rel="noreferrer" className="tm-support-link"><span className="tm-wa-mark">✆</span><span><small>WHATSAPP SUPPORT</small><b>{s.label}</b></span><ArrowUpRight size={18}/></a>)}</div></section>
    <footer className="tm-footer"><Link href="/" className="tm-logo"><span className="tm-logo-mark"><Utensils size={17}/></span><span>tapmenu<span className="tm-dot">.</span></span></Link><span>© 2026 TapMenu. Built for better hospitality.</span><div><Link href="/login">Staff sign in</Link><Link href="/pricing">Plans</Link><Link href="/login">Owner login</Link><Link href="/platform">Platform admin</Link></div></footer>
  </main>;
}
