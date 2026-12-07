"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, ArrowUpRight, BarChart3, Check, ChefHat, ChevronRight, Clock3, LayoutDashboard, QrCode, ShieldCheck, Utensils, WalletCards, Users, Sparkles, Menu as MenuIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { ThreeHeroScene } from "@/components/three-hero-scene";

const support = [{ label: "97622 01665", href: "https://wa.me/919762201665" }, { label: "88599 85492", href: "https://wa.me/918859985492" }];
const features = [
  { icon: QrCode, number: "01", title: "Guest menu & QR ordering", text: "A mobile-first menu with dish details, photos, variants, add-ons and table-linked ordering.", tone: "rose" },
  { icon: Clock3, number: "02", title: "Connected order workflow", text: "Follow orders from guest request and team verification through preparation, service and completion.", tone: "gold" },
  { icon: ChefHat, number: "03", title: "Kitchen Display", text: "Station-based KOT workflow, item-level preparation, live queue updates and ready handoff.", tone: "green" },
  { icon: LayoutDashboard, number: "04", title: "Tables & floor operations", text: "Keep table context, occupancy, active orders and guest service requests in view.", tone: "wine" },
  { icon: WalletCards, number: "05", title: "Cashier & billing", text: "Work with live bills, payment records and cashier tools in a dedicated workspace.", tone: "blue" },
  { icon: Users, number: "06", title: "Role-based team access", text: "Give owners, managers, waiters, kitchen staff and cashiers focused workspaces.", tone: "dark" },
  { icon: BarChart3, number: "07", title: "Business visibility", text: "Bring order activity, revenue views and available reports into the owner workspace.", tone: "gold" },
  { icon: ShieldCheck, number: "08", title: "Owner controls", text: "Manage restaurant settings, team access, billing and service preferences from one place.", tone: "rose" }
];

export default function LandingPage() {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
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

  return <main className="tmx-landing">
    <div className="tmx-grain" aria-hidden="true"/>
    <header className="tmx-nav">
      <Link href="/" className="tmx-brand"><span className="tmx-brand-mark"><Utensils size={18}/></span><span>tapmenu<span>.</span></span></Link>
      <nav className={menuOpen ? "tmx-nav-links open" : "tmx-nav-links"}>
        <a href="#platform" onClick={() => setMenuOpen(false)}>Platform</a>
        <a href="#workflow" onClick={() => setMenuOpen(false)}>How it works</a>
        <a href="#teams" onClick={() => setMenuOpen(false)}>For your team</a>
        <a href="#faq" onClick={() => setMenuOpen(false)}>FAQs</a>
      </nav>
      <div className="tmx-nav-actions"><Link href="/login" className="tmx-signin">Sign in</Link><Link href="/signup" className="tmx-nav-cta">Start exploring <ArrowUpRight size={15}/></Link></div>
      <button className="tmx-menu-toggle" aria-label="Toggle navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen(v => !v)}><MenuIcon size={21}/></button>
    </header>

    <section className="tmx-hero">
      <div className="tmx-hero-copy">
        <motion.div className="tmx-eyebrow-pill" initial={reduceMotion ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}><i/> THE RESTAURANT OPERATING PLATFORM</motion.div>
        <motion.h1 initial={reduceMotion ? false : { opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .65 }}>Every part of your restaurant.<br/><em>Finally in sync.</em></motion.h1>
        <motion.p className="tmx-hero-lead" initial={reduceMotion ? false : { opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .08, duration: .65 }}>From the guest’s first menu scan to the kitchen pass, the table, the bill and the owner’s view—TapMenu brings everyday restaurant operations into one connected workspace.</motion.p>
        <motion.div className="tmx-hero-actions" initial={reduceMotion ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .16, duration: .6 }}><Link href="/signup" className="tmx-button-primary">Explore TapMenu <ArrowRight size={17}/></Link><a href="#platform" className="tmx-button-quiet">Discover the platform <ChevronRight size={16}/></a></motion.div>
        <div className="tmx-trust-points"><span><Check size={14}/> Guest app installation not required</span><span><ShieldCheck size={14}/> Role-based workspaces</span></div>
      </div>
      <motion.div className="tmx-hero-art" initial={reduceMotion ? false : { opacity: 0, scale: .96, y: 16 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ duration: .8, delay: .12 }}>
        <div className="tmx-scene-frame"><ThreeHeroScene/></div>
        <div className="tmx-art-glow"/>
        <div className="tmx-float-card tmx-float-top"><span className="tmx-float-icon rose"><QrCode size={17}/></span><span><b>Guest ordering</b><small>Menu to order</small></span><i>01</i></div>
        <div className="tmx-float-card tmx-float-side"><span className="tmx-float-icon green"><ChefHat size={17}/></span><span><b>Kitchen workflow</b><small>Station by station</small></span><i className="tmx-live-indicator"/></div>
        <div className="tmx-flow-preview"><div className="tmx-preview-head"><span>ONE CONNECTED FLOW</span><b><i/> LIVE WORKSPACE</b></div><div className="tmx-preview-steps"><span><QrCode size={15}/> Menu</span><i/><span><Clock3 size={15}/> Orders</span><i/><span><ChefHat size={15}/> Kitchen</span><i/><span><WalletCards size={15}/> Bill</span></div><div className="tmx-preview-foot"><span>Guest experience</span><span>Team operations</span><span>Owner control</span></div></div>
      </motion.div>
    </section>

    <div className="tmx-capability-strip"><span>BUILT FOR THE FULL SERVICE JOURNEY</span><div><b>MENU</b><i/> <b>ORDERS</b><i/> <b>KITCHEN</b><i/> <b>TABLES</b><i/> <b>CASHIER</b><i/> <b>TEAM</b></div></div>

    <section className="tmx-section tmx-platform" id="platform">
      <div className="tmx-section-heading"><span className="tmx-eyebrow">ONE PLATFORM. MANY MOVING PARTS.</span><h2>Not just a QR menu.<br/><em>Your restaurant, connected.</em></h2><p>Give every role a clear place to work, while the guest journey and the back-of-house stay connected.</p></div>
      <div className="tmx-feature-grid">{features.map((f, index) => <motion.article key={f.number} className="tmx-feature-card" initial={reduceMotion ? false : { opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: .15 }} transition={{ duration: .45, delay: reduceMotion ? 0 : index * .045 }}><div className="tmx-feature-meta"><span className={"tmx-feature-icon " + f.tone}><f.icon size={20}/></span><small>{f.number}</small></div><h3>{f.title}</h3><p>{f.text}</p><span className="tmx-feature-arrow"><ArrowUpRight size={17}/></span></motion.article>)}</div>
    </section>

    <section className="tmx-workflow" id="workflow"><div className="tmx-workflow-copy"><span className="tmx-eyebrow">A FLOW YOUR TEAM CAN FOLLOW</span><h2>From scan to serve,<br/><em>without the chaos.</em></h2><p>Keep the important steps visible. Guests place orders, your team verifies them, the kitchen prepares each dish, and service staff can see what is ready.</p><div className="tmx-flow-list"><article><b>01</b><span><strong>Guests explore</strong><small>Open the restaurant menu from a QR code or supported NFC card.</small></span></article><article><b>02</b><span><strong>Orders reach the team</strong><small>Use the connected order workflow to review and move requests forward.</small></span></article><article><b>03</b><span><strong>Kitchen prepares</strong><small>Station-based tickets keep dishes and preparation status clear.</small></span></article><article><b>04</b><span><strong>Service stays informed</strong><small>Ready status and table context help the team complete the guest experience.</small></span></article></div></div><div className="tmx-workflow-visual"><div className="tmx-workflow-orbit orbit-one"/><div className="tmx-workflow-orbit orbit-two"/><div className="tmx-workflow-center"><span><Sparkles size={24}/></span><b>One restaurant.<br/>One rhythm.</b><small>POWERED BY TAPMENU</small></div><div className="tmx-workflow-node node-a"><QrCode size={19}/><b>Guest</b></div><div className="tmx-workflow-node node-b"><ChefHat size={19}/><b>Kitchen</b></div><div className="tmx-workflow-node node-c"><Users size={19}/><b>Service</b></div><div className="tmx-workflow-node node-d"><BarChart3 size={19}/><b>Owner</b></div></div></section>

    <section className="tmx-team-section" id="teams"><div className="tmx-section-heading centered"><span className="tmx-eyebrow">A CLEAR WORKSPACE FOR EVERY ROLE</span><h2>One team. <em>Different views.</em></h2><p>Each person sees the tools that help them do their part of the shift.</p></div><div className="tmx-role-grid"><article><span className="role-icon"><LayoutDashboard/></span><b>Owner & Manager</b><p>Restaurant settings, menus, tables, billing, team access and business visibility.</p></article><article><span className="role-icon"><ChefHat/></span><b>Kitchen team</b><p>Station queues, preparation stages, overdue items and ready handoff.</p></article><article><span className="role-icon"><Users/></span><b>Waiter & Service</b><p>Table context, guest requests and service workflow.</p></article><article><span className="role-icon"><WalletCards/></span><b>Cashier</b><p>Order bills, payment records and cashier workspace tools.</p></article></div></section>

    <section className="tmx-guest-band"><div className="tmx-guest-visual"><div className="tmx-guest-phone"><div className="tmx-guest-notch"/><span className="tmx-eyebrow">THE GUEST SIDE</span><b>A more thoughtful<br/>way to order.</b><div className="tmx-dish-row"><span>🥗</span><span><b>Explore the menu</b><small>Photos · Choices · Details</small></span></div><div className="tmx-dish-row"><span>🍽️</span><span><b>Make it yours</b><small>Variants · Add-ons · Notes</small></span></div><div className="tmx-guest-cart">Your order <b>View cart <ArrowRight size={13}/></b></div></div></div><div className="tmx-guest-copy"><span className="tmx-eyebrow">A BETTER FIRST IMPRESSION</span><h2>Let the guest experience<br/><em>feel effortless.</em></h2><p>A clean mobile menu, clear dish customisation, a dedicated cart and live order tracking help guests stay informed without downloading an app.</p><div className="tmx-guest-checks"><span><Check/> Restaurant-branded menu</span><span><Check/> Customisable dishes</span><span><Check/> Order tracking and completion updates</span></div><Link href="/signup" className="tmx-text-link">Bring TapMenu to your restaurant <ArrowRight size={16}/></Link></div></section>

    <section className="tmx-trial-section"><div className="tmx-trial-card"><div><span className="tmx-eyebrow">START WITH A CLEAR VIEW</span><h2>Explore the platform.<br/><em>Find your rhythm.</em></h2><p>Eligible new accounts can explore the available 3-day trial before choosing a paid plan.</p><div className="tmx-trial-notes"><span><Check/> No automatic paid activation</span><span><Check/> Paid plans reviewed before activation</span></div></div><div className="tmx-trial-action"><strong>03<small>DAYS</small></strong><span>AVAILABLE TRIAL</span><Link href="/signup" className="tmx-button-primary">Start exploring <ArrowRight size={16}/></Link><Link href="/pricing" className="tmx-plan-link">Compare available plans <ChevronRight size={15}/></Link></div></div></section>

    <section className="tmx-faq-section" id="faq"><div className="tmx-section-heading centered"><span className="tmx-eyebrow">GOOD TO KNOW</span><h2>Questions, <em>answered.</em></h2></div><div className="tmx-faq-grid"><details><summary>Is TapMenu only a QR menu?</summary><p>No. TapMenu connects guest ordering with restaurant operations such as menu management, tables, order workflows, Kitchen Display, cashier and billing tools, team workspaces and available business insights.</p></details><details><summary>Do guests need to install an app?</summary><p>No. Guests can open the restaurant menu in a mobile browser by scanning the restaurant QR code or tapping a supported NFC card.</p></details><details><summary>Can I explore before choosing a paid plan?</summary><p>Eligible new accounts can explore the available 3-day trial. Current plan details and limits are shown on the pricing page.</p></details><details><summary>Does choosing a plan activate it immediately?</summary><p>No. Paid subscriptions are activated after the restaurant’s payment is reviewed and confirmed in its billing workspace.</p></details><details><summary>Can my team use different workspaces?</summary><p>Yes. TapMenu provides role-based workspaces for owners, managers, waiters, kitchen staff and cashiers.</p></details><details><summary>Can I manage the menu after setup?</summary><p>Restaurant teams can manage menu content and availability from the workspace, subject to their role permissions.</p></details></div></section>

    <section className="tmx-support-section" id="support"><div><span className="tmx-eyebrow">REAL PEOPLE. HERE TO HELP.</span><h2>Let’s make your next shift<br/><em>feel more organised.</em></h2><p>Questions about setup, plans or getting started? Reach the TapMenu support team.</p></div><div className="tmx-support-links">{support.map(s => <a key={s.label} href={s.href} target="_blank" rel="noreferrer"><span>✆</span><small>WHATSAPP SUPPORT</small><b>{s.label}</b><ArrowUpRight size={17}/></a>)}</div></section>

    <footer className="tmx-footer"><Link href="/" className="tmx-brand"><span className="tmx-brand-mark"><Utensils size={17}/></span><span>tapmenu<span>.</span></span></Link><span>© 2026 TapMenu. Built for better hospitality.</span><div><Link href="/login">Staff sign in</Link><Link href="/pricing">Plans</Link><Link href="/platform">Platform admin</Link></div></footer>
  </main>;
}
