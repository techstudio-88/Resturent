"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { Activity, BarChart3, BellRing, ClipboardList, CreditCard, Home, LayoutDashboard, LogOut, LoaderCircle, Package, QrCode, Settings2, ShieldCheck, Store, Users, UtensilsCrossed, Wallet, Armchair } from "lucide-react";
import "@/app/waiter/waiter.css";

const ownerItems = [
  { href: "/workspace", label: "Home", icon: LayoutDashboard },
  { href: "/orders", label: "Orders", icon: ClipboardList },
  { href: "/menu", label: "Menu", icon: UtensilsCrossed },
  { href: "/tables", label: "Tables", icon: QrCode },
  { href: "/analytics", label: "Insights", icon: BarChart3 },
];
const waiterItems = [
  { href: "/waiter", label: "Dashboard", icon: Home },
  { href: "/orders", label: "Orders", icon: ClipboardList },
  { href: "/tables", label: "Tables", icon: Armchair },
  { href: "/service-requests", label: "Requests", icon: BellRing },
  { href: "/waiter/activity", label: "Activity", icon: Activity },
];
const managerItems = [
  { href: "/workspace", label: "Overview", icon: LayoutDashboard },
  { href: "/orders", label: "Orders", icon: ClipboardList },
  { href: "/tables", label: "Floor", icon: Armchair },
  { href: "/team", label: "Team", icon: Users },
  { href: "/inventory", label: "Stock", icon: Package },
  { href: "/menu", label: "Menu", icon: UtensilsCrossed },
  { href: "/customers", label: "Guests", icon: Users },
  { href: "/analytics", label: "Reports", icon: BarChart3 },
];
const cashierItems = [
  { href: "/cashier", label: "Home", icon: LayoutDashboard },
  { href: "/cashier#billing", label: "Billing", icon: ClipboardList },
  { href: "/cashier#payments", label: "Payments", icon: Wallet },
  { href: "/cashier#shift", label: "My Shift", icon: CreditCard },
  { href: "/cashier#history", label: "History", icon: Activity },
];
const adminPlatformItems = [
  { href: "/platform#overview", label: "Overview", icon: LayoutDashboard },
  { href: "/platform#tenants", label: "Tenants", icon: Store },
  { href: "/platform#plans", label: "Plans", icon: CreditCard },
  { href: "/platform#payments", label: "Payments", icon: Wallet },
  { href: "/platform#admins", label: "Admins", icon: ShieldCheck },
];
const adminPortalItems = [
  { href: "/platform", label: "Platform", icon: ShieldCheck },
  { href: "/workspace", label: "Workspace", icon: Store },
  { href: "/billing", label: "Billing", icon: Wallet },
  { href: "/team", label: "Team", icon: Users },
  { href: "/settings", label: "Settings", icon: Settings2 },
];
const extraItems = [
  { href: "/analytics", label: "Insights", icon: BarChart3 },
  { href: "/inventory", label: "Stock", icon: Package },
];

export function PortalMobileNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const signOut = async () => { if (signingOut) return; setSigningOut(true); const supabase = getSupabaseBrowserClient(); if (supabase) await supabase.auth.signOut(); router.replace("/login"); router.refresh(); };
  const [activeHash, setActiveHash] = useState("#overview");
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(pathname.startsWith("/platform"));
  const [memberRole, setMemberRole] = useState<string>("owner");
  useEffect(() => {
    let active = true;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    void supabase.rpc("get_my_tapmenu_context").then(({ data, error }) => {
      if (active && !error) { const context = data as { is_platform_admin?: boolean; memberships?: { role?: string }[] } | null; setIsPlatformAdmin(Boolean(context?.is_platform_admin)); setMemberRole(context?.memberships?.[0]?.role ?? "owner"); }
    });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    const syncHash = () => setActiveHash(window.location.hash || "#overview");
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, []);
  if (pathname.startsWith("/kitchen")) return null;
  const isAdmin = pathname.startsWith("/platform") || isPlatformAdmin;
  const isPlatformConsole = pathname.startsWith("/platform");
  const adminItems = isPlatformConsole ? adminPlatformItems : adminPortalItems;
  const isWaiter = memberRole === "waiter";
  const isCashier = memberRole === "cashier";
  const isManager = memberRole === "manager";
  const items = isAdmin ? adminItems : isWaiter ? waiterItems : isCashier ? cashierItems : isManager ? managerItems.slice(0,5) : ownerItems;
  const desktopItems = isAdmin ? adminItems : isWaiter ? waiterItems : isCashier ? cashierItems : isManager ? managerItems : [...ownerItems.slice(0, 3), ...extraItems.filter(item => item.href !== "/analytics"), ...ownerItems.slice(3), { href: "/customers", label: "Customers", icon: Users }, { href: "/billing", label: "Billing", icon: Wallet }, { href: "/team", label: "Team", icon: Users }, { href: "/settings", label: "Settings", icon: Settings2 }];
  const hasNativeWorkspaceDock = pathname === "/workspace";
  const isActive = (href: string) => {
    if (href.includes("#")) return pathname === href.slice(0,href.indexOf("#")) && (pathname === "/platform" ? activeHash : (typeof window !== "undefined" ? window.location.hash : "")) === href.slice(href.indexOf("#"));
    return pathname === href || (href !== "/workspace" && pathname.startsWith(href + "/"));
  };
  if (isWaiter && !isAdmin) return <>
    <aside className="waiter-sidebar"><Link href="/waiter" className="waiter-brand"><span>TM</span><div><strong>TapMenu</strong><small>WAITER WORKSPACE</small></div></Link><div className="waiter-sidebar-label">SERVICE</div>{waiterItems.map(item => { const Icon=item.icon; const active=isActive(item.href); return <Link key={item.href} href={item.href} className={"waiter-side-link "+(active?"active":"")} aria-current={active?"page":undefined}><Icon size={17}/><span>{item.label}</span>{item.href==="/service-requests"&&<i/>}</Link>; })}<div className="waiter-sidebar-foot"><span className="waiter-live-dot"/> Live service workspace</div></aside>
    <nav className="waiter-mobile-nav" aria-label="Waiter navigation">{waiterItems.map(item=>{const Icon=item.icon;const active=isActive(item.href);return <Link key={item.href} href={item.href} className={active?"active":""} aria-current={active?"page":undefined}><Icon size={18}/><span>{item.label}</span></Link>;})}</nav>
    <button type="button" className="portal-quick-logout" onClick={()=>void signOut()} disabled={signingOut}>{signingOut?<LoaderCircle size={16} className="tm-spin"/>:<LogOut size={16}/>}<span>{signingOut?"Signing out":"Log out"}</span></button>
  </>;
  return (
    <>
      <nav className="portal-desktop-dock" aria-label={isAdmin ? "Platform navigation" : "Workspace shortcuts"}>
        {desktopItems.map((item) => { const Icon = item.icon; const active = isActive(item.href); return <Link key={item.href} href={item.href} title={item.label} aria-label={item.label} aria-current={active ? "page" : undefined} className={active ? "active" : ""}><Icon size={17}/><span>{item.label}</span></Link>; })}
      </nav>
      {!hasNativeWorkspaceDock && <nav className="portal-mobile-dock" aria-label={isAdmin ? "Platform navigation" : "Workspace navigation"}>
        {items.map((item) => { const Icon = item.icon; const active = isActive(item.href); return <Link key={item.href} href={item.href} title={item.label} aria-label={item.label} aria-current={active ? "page" : undefined} className={active ? "active" : ""}><Icon size={19} strokeWidth={active ? 2.3 : 1.8}/><span>{item.label}</span></Link>; })}
      </nav>}
      <button type="button" className="portal-quick-logout" onClick={()=>void signOut()} disabled={signingOut}>{signingOut?<LoaderCircle size={16} className="tm-spin"/>:<LogOut size={16}/>}<span>{signingOut?"Signing out":"Log out"}</span></button>
    </>
  );
}
