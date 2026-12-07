"use client";

import Link from "next/link";
import { motion, useReducedMotion, useScroll, useSpring, useTransform, type Variants } from "framer-motion";
import { ThreeHeroScene } from "@/components/three-hero-scene";
import { ArrowRight, ArrowUpRight, BarChart3, Check, ChefHat, ChevronRight, Clock3, LayoutDashboard, Menu, QrCode, ShieldCheck, Utensils, WalletCards, Wifi, X, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const rise: Variants = { hidden: { opacity: 0, y: 28 }, show: { opacity: 1, y: 0, transition: { duration: .7, ease: "easeOut" } } };
const stagger: Variants = { hidden: {}, show: { transition: { staggerChildren: .12 } } };
const support = [{ label: "97622 01665", href: "https://wa.me/919762201665" }, { label: "88599 85492", href: "https://wa.me/918859985492" }];

export default function LandingPage() {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    let active = true;
    void supabase.auth.getSession().then(async ({ data }) => {
      if (!active || !data.session) return;
      const { data: context, error } = await supabase.rpc("get_my_tapmenu_context");
      if (!active || error) return;
      const ctx = (context ?? {}) as { disabled?: boolean; is_platform_admin?: boolean; memberships?: { role?: string; status?: string }[] };
      if (ctx.disabled) { router.replace("/login"); return; }
      if (ctx.is_platform_admin) { router.replace("/platform"); return; }
      const membership = ctx.memberships?.[0];
      if (!membership) { router.replace("/onboarding"); return; }
      if (membership.status === "suspended") { router.replace("/billing?workspace=suspended"); return; }
      const destination: Record<string, string> = { owner: "/workspace", manager: "/workspace", waiter: "/waiter", kitchen: "/kitchen", cashier: "/cashier" };
      router.replace(destination[membership.role ?? ""] ?? "/workspace");
    });
    return () => { active = false; };
  }, [router]);
  const reduceMotion = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const scrollProgress = useSpring(scrollYProgress, { stiffness: 90, damping: 24, restDelta: 0.001 });
  const heroParallax = useTransform(scrollYProgress, [0, 0.38], [0, -64]);
  return <main className="tm-landing">
    <motion.div className="tm-scroll-progress" style={{ scaleX: scrollProgress }} aria-hidden="true"/>
    <div className="tm-noise" aria-hidden="true"/>
    <header className="tm-nav">
      <Link href="/" className="tm-logo"><span className="tm-logo-mark"><Utensils size={19}/></span><span>tapmenu<span className="tm-dot">.</span></span></Link>
      <nav className={menuOpen ? "tm-nav-links is-open" : "tm-nav-links"}>
        <a href="#platform" onClick={()=>setMenuOpen(false)}>Platform</a><a href="#how" onClick={()=>setMenuOpen(false)}>How it works</a><a href="#plans" onClick={()=>setMenuOpen(false)}>Plans</a><a href="#support" onClick={()=>setMenuOpen(false)}>Support</a>
      </nav>
      <div className="tm-nav-actions"><Link href="/login" className="tm-login">Sign in</Link><Link href="/signup" className="tm-nav-cta">Try TapMenu <ArrowUpRight size={15}/></Link></div>
      <button className="tm-menu-toggle" aria-label="Toggle menu" onClick={()=>setMenuOpen(v=>!v)}>{menuOpen?<X/>:<Menu/>}</button>
    </header>

    <section className="tm-hero">
      <div className="tm-hero-glow tm-glow-one"/><div className="tm-hero-glow tm-glow-two"/>
      <div className="tm-hero-grid">
        <motion.div className="tm-hero-copy" initial="hidden" animate="show" variants={stagger}>
          <motion.div variants={rise} className="tm-kicker"><span className="tm-kicker-pulse"/> THE RESTAURANT OPERATING SYSTEM <span className="tm-kicker-line"/></motion.div>
          <motion.h1 variants={rise}>A better way to<br/><em>run your restaurant.</em></motion.h1>
          <motion.p variants={rise} className="tm-hero-sub">From the first QR scan to the final kitchen ticket. Bring orders, tables, menus, staff and business insights together in one beautifully connected workspace.</motion.p>
          <motion.div variants={rise} className="tm-hero-buttons"><Link href="/signup" className="tm-primary-btn">Try TapMenu <ArrowRight size={17}/></Link><Link href="/login" className="tm-play-btn">Sign in <ArrowUpRight size={16}/></Link></motion.div>
          <motion.div variants={rise} className="tm-trust-row"><span><Check size={14}/> No card required to explore</span><span><ShieldCheck size={14}/> Secure restaurant workspaces</span></motion.div>
        </motion.div>
        <motion.div className="tm-hero-visual" style={{ y: reduceMotion ? 0 : heroParallax }} initial={reduceMotion?"show":"hidden"} animate="show" variants={rise}>\n          <ThreeHeroScene/>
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
        {[{icon:QrCode,title:"QR menu & table ordering",desc:"Table-linked QR codes, digital menus, dish photos, categories and guest ordering.",tone:"pink",n:"01"},{icon:Utensils,title:"Dish customization",desc:"Sizes, variants, add-ons, required choices, conditional groups and cooking notes.",tone:"gold",n:"02"},{icon:Clock3,title:"Live order management",desc:"Track new, accepted, preparing, ready and served orders in a connected queue.",tone:"green",n:"03"},{icon:ChefHat,title:"Kitchen display system",desc:"Kitchen tickets, station assignments, item-level preparation and ready updates.",tone:"wine",n:"04"},{icon:LayoutDashboard,title:"Tables & floor control",desc:"Table QR mapping, occupancy visibility, active bills and guest service requests.",tone:"blue",n:"05"},{icon:WalletCards,title:"Cashier & billing",desc:"Live bills, split payments, cash/UPI/card records, shifts and reconciliation.",tone:"dark",n:"06"},{icon:BarChart3,title:"Analytics & reports",desc:"Restaurant performance, order activity, revenue insights and CSV reporting.",tone:"pink",n:"07"},{icon:Wifi,title:"Inventory & stock",desc:"Stock levels, low-stock visibility, stock movements and recipe consumption.",tone:"green",n:"08"},{icon:ShieldCheck,title:"Team & role workspaces",desc:"Dedicated Owner, Manager, Waiter, Kitchen and Cashier access experiences.",tone:"gold",n:"09"},{icon:Utensils,title:"Customer management",desc:"Customer records, order context, feedback and service history.",tone:"wine",n:"10"},{icon:WalletCards,title:"Plans & subscriptions",desc:"Restaurant onboarding, trial status, plan visibility and billing workflows.",tone:"blue",n:"11"},{icon:LayoutDashboard,title:"Super Admin workspace",desc:"Platform-level restaurant oversight, access administration and audit controls.",tone:"dark",n:"12"}].map(f=><motion.article variants={rise} className="tm-feature-card" key={f.n}><div className="tm-feature-top"><span className={"tm-feature-icon "+f.tone}><f.icon size={21}/></span><small>{f.n}</small></div><h3>{f.title}</h3><p>{f.desc}</p><span className="tm-feature-arrow"><ArrowUpRight size={17}/></span></motion.article>)}
      </motion.div>
    </section>

    <section className="tm-benefits" aria-labelledby="tm-benefits-title">
      <div className="tm-section-heading"><span className="tm-eyebrow">BUILT AROUND YOUR EVERYDAY SERVICE</span><h2 id="tm-benefits-title">A smoother shift.<br/><em>A stronger business.</em></h2><p>Give every part of your restaurant a clearer way to work, without adding another disconnected tool.</p></div>
      <div className="tm-benefit-grid">
        <article><span>01</span><h3>Serve guests faster</h3><p>Let guests browse, customise and place table orders from their own phone—without installing an app.</p></article>
        <article><span>02</span><h3>Keep every team in sync</h3><p>Connect waiter verification, kitchen tickets and order progress in one shared workflow.</p></article>
        <article><span>03</span><h3>Stay in control</h3><p>Manage menus, tables, staff access, billing and restaurant activity from your workspace.</p></article>
        <article><span>04</span><h3>See the bigger picture</h3><p>Bring daily operations and available business insights together as your restaurant grows.</p></article>
      </div>
      <div className="tm-benefit-cta"><div><b>Ready to simplify your restaurant operations?</b><small>Explore the platform, then choose the plan that fits your service.</small></div><Link href="/pricing" className="tm-primary-btn">Explore pricing <ArrowRight size={16}/></Link></div>
    </section>

    <section className="tm-showcase" id="how"><div className="tm-showcase-inner"><div className="tm-showcase-copy"><span className="tm-eyebrow">A FLOW THAT JUST MAKES SENSE</span><h2>From scan to serve,<br/><em>beautifully connected.</em></h2><p>Guests scan a table QR code, explore your menu and place an order. Your team sees it instantly. The kitchen gets the ticket. You stay in control.</p><div className="tm-flow-list"><div><span>01</span><b>Guest scans the QR</b><small>Opens your restaurant&apos;s digital menu</small></div><div><span>02</span><b>Order reaches your team</b><small>Live order updates across the workspace</small></div><div><span>03</span><b>Kitchen prepares & serves</b><small>Clear tickets and status visibility</small></div></div><Link href="/signup" className="tm-text-link">Try TapMenu <ArrowRight size={16}/></Link></div>
      <div className="tm-phone-stage"><div className="tm-phone-glow"/><div className="tm-phone"><div className="tm-phone-notch"/><div className="tm-phone-screen"><div className="tm-phone-cover"><span>THE GARDEN TABLE</span><b>Good food.<br/>Good moments.</b><small>FRESH · LOCAL · DELICIOUS</small></div><div className="tm-phone-body"><div className="tm-phone-welcome"><b>Explore our menu</b><small>Made fresh, just for you</small></div><div className="tm-food-card"><div className="tm-food-art art-one">🥗</div><span><b>Garden harvest bowl</b><small>Fresh greens · Avocado</small><strong>₹249</strong></span><button>+</button></div><div className="tm-food-card"><div className="tm-food-art art-two">🍝</div><span><b>Creamy pesto pasta</b><small>Herbs · Parmesan</small><strong>₹329</strong></span><button>+</button></div><div className="tm-phone-cart"><span>2 items · ₹578</span><b>View cart <ArrowRight size={13}/></b></div></div></div></div><div className="tm-scan-chip"><QrCode size={18}/><span><b>One scan.</b><small>Entire menu.</small></span></div><div className="tm-sync-chip"><Wifi size={16}/><span>Orders synced live</span><i/></div></div>
    </div></section>

    <section className="tm-plans" id="plans"><div className="tm-section-heading centered"><span className="tm-eyebrow">START SIMPLE. GROW WITH CONFIDENCE.</span><h2>Bring every shift<br/><em>into one rhythm.</em></h2><p>Explore TapMenu for your restaurant, then choose a plan when you are ready.</p></div><div className="tm-trial-card"><div className="tm-trial-left"><span className="tm-trial-pill"><Zap size={13}/> YOUR FIRST 3 DAYS</span><h3>Everything starts<br/>with a <em>free trial.</em></h3><p>Set up your restaurant, explore the tools and see how TapMenu fits your service flow.</p><div className="tm-trial-checks"><span><Check/> 3-day trial for new accounts</span><span><Check/> No automatic paid activation</span><span><Check/> Human-reviewed plan activation</span></div></div><div className="tm-trial-right"><span className="tm-trial-number">03<small>DAYS</small></span><span className="tm-trial-caption">TO EXPLORE TAPMENU</span><Link href="/signup" className="tm-primary-btn">Try TapMenu <ArrowRight size={16}/></Link><Link href="/pricing" className="tm-plan-link">Compare available plans <ChevronRight size={15}/></Link></div></div></section>

    <section className="tm-owner-cta"><div className="tm-owner-icon"><WalletCards size={24}/></div><div><span className="tm-eyebrow">FOR RESTAURANT OWNERS</span><h2>Your restaurant.<br/><em>Your own workspace.</em></h2><p>Create your restaurant, invite your team and manage daily operations from one secure portal.</p></div><div className="tm-owner-actions"><Link href="/signup" className="tm-primary-btn">Try TapMenu <ArrowRight size={16}/></Link><Link href="/login" className="tm-outline-btn">Open owner portal</Link></div></section>

    <section className="tm-faq" id="faq">
      <div className="tm-section-heading centered"><span className="tm-eyebrow">GOOD TO KNOW</span><h2>Questions, <em>answered.</em></h2><p>A few details to help you decide if TapMenu is right for your restaurant.</p></div>
      <div className="tm-faq-list">
        <details><summary>Is TapMenu only a QR menu?</summary><p>No. TapMenu connects guest ordering with restaurant operations, including menu management, tables, order workflows, Kitchen Display, cashier and billing tools, team workspaces and available business insights.</p></details>
        <details><summary>Do guests need to install an app?</summary><p>No. Guests can open the restaurant menu in their mobile browser by scanning the restaurant’s QR code or tapping a supported NFC card.</p></details>
        <details><summary>Can I explore before choosing a paid plan?</summary><p>New verified accounts can explore the available 3-day trial. Review the current plan details and included limits on the pricing page.</p></details>
        <details><summary>Does choosing a plan activate it immediately?</summary><p>No. Paid subscriptions are activated after the restaurant’s payment is reviewed and confirmed in its billing workspace.</p></details>
        <details><summary>Can my team use different workspaces?</summary><p>TapMenu provides role-based workspaces so restaurant owners, managers, waiters, kitchen staff and cashiers can access the tools intended for their role.</p></details>
      </div>
    </section>
    <section className="tm-support" id="support"><div><span className="tm-eyebrow">REAL PEOPLE. HERE TO HELP.</span><h2>Need a hand?<br/><em>Talk to our team.</em></h2><p>Questions about setup, plans or getting started? Reach TapMenu support on WhatsApp.</p></div><div className="tm-support-list">{support.map(s=><a key={s.label} href={s.href} target="_blank" rel="noreferrer" className="tm-support-link"><span className="tm-wa-mark">✆</span><span><small>WHATSAPP SUPPORT</small><b>{s.label}</b></span><ArrowUpRight size={18}/></a>)}</div></section>
    <footer className="tm-footer"><Link href="/" className="tm-logo"><span className="tm-logo-mark"><Utensils size={17}/></span><span>tapmenu<span className="tm-dot">.</span></span></Link><span>© 2026 TapMenu. Built for better hospitality.</span><div><Link href="/login">Staff sign in</Link><Link href="/pricing">Plans</Link><Link href="/login">Owner login</Link><Link href="/platform">Platform admin</Link></div></footer>
  </main>;
}
