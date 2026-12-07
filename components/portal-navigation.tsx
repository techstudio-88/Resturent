"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  Activity, BarChart3, BellRing, ChefHat, ClipboardList, CreditCard,
  Home, LayoutDashboard, LogOut, LoaderCircle, Package, QrCode,
  Settings2, ShieldCheck, Store, Users, UtensilsCrossed, Wallet,
  Armchair, ChevronLeft, ChevronRight, Menu, X,
} from "lucide-react";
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
const kitchenItems = [
  { href: "/kitchen", label: "Kitchen display", icon: ChefHat },
  { href: "/kitchen#new", label: "New tickets", icon: ClipboardList },
  { href: "/kitchen#preparing", label: "Preparing", icon: Activity },
  { href: "/kitchen#ready", label: "Ready handoff", icon: BellRing },
  { href: "/kitchen#history", label: "Order history", icon: CreditCard },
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
  { href: "/settings", label: "Settings", icon: Settings2 },
];
const cashierItems = [
  { href: "/cashier", label: "Overview", icon: LayoutDashboard },
  { href: "/cashier#billing", label: "Billing", icon: ClipboardList },
  { href: "/cashier#payments", label: "Payments", icon: Wallet },
  { href: "/cashier#shift", label: "My shift", icon: CreditCard },
  { href: "/cashier#history", label: "History", icon: Activity },
];
const adminPlatformItems = [
  { href: "/platform#overview", label: "Overview", icon: LayoutDashboard },
  { href: "/platform#tenants", label: "Tenants", icon: Store },
  { href: "/platform#plans", label: "Plans", icon: CreditCard },
  { href: "/platform#payments", label: "Payments", icon: Wallet },
  { href: "/platform#admins", label: "Admins", icon: ShieldCheck },
  { href: "/platform#audit", label: "Audit log", icon: Activity },
];
const adminPortalItems = [
  { href: "/platform", label: "Platform", icon: ShieldCheck },
  { href: "/workspace", label: "Workspace", icon: Store },
  { href: "/billing", label: "Billing", icon: Wallet },
  { href: "/team", label: "Team", icon: Users },
  { href: "/settings", label: "Settings", icon: Settings2 },
];

export function PortalMobileNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const [activeHash, setActiveHash] = useState("#overview");
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(pathname.startsWith("/platform"));
  const [memberRole, setMemberRole] = useState<string>("owner");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const signOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    const supabase = getSupabaseBrowserClient();
    if (supabase) await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  };

  useEffect(() => {
    let active = true;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    void supabase.rpc("get_my_tapmenu_context").then(({ data, error }) => {
      if (active && !error) {
        const context = data as { is_platform_admin?: boolean; memberships?: { role?: string }[] } | null;
        setIsPlatformAdmin(Boolean(context?.is_platform_admin));
        setMemberRole(context?.memberships?.[0]?.role ?? "owner");
      }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const syncHash = () => setActiveHash(window.location.hash || "#overview");
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, []);

  useEffect(() => { setMobileOpen(false); }, [pathname]);

  const isAdmin = pathname.startsWith("/platform") || isPlatformAdmin;
  const isPlatformConsole = pathname.startsWith("/platform");
  const isWaiter = memberRole === "waiter" && !isAdmin;
  const isKitchen = pathname.startsWith("/kitchen") || (memberRole === "kitchen" && !isAdmin);
  const isCashier = memberRole === "cashier" && !isAdmin;
  const isManager = memberRole === "manager" && !isAdmin;
  const items = isAdmin ? (isPlatformConsole ? adminPlatformItems : adminPortalItems)
    : isKitchen ? kitchenItems : isWaiter ? waiterItems : isCashier ? cashierItems : isManager ? managerItems : ownerItems;
  const roleLabel = isAdmin ? "PLATFORM CONTROL" : isKitchen ? "KITCHEN WORKSPACE" : isWaiter ? "WAITER WORKSPACE" : isCashier ? "CASHIER WORKSPACE" : isManager ? "MANAGER WORKSPACE" : "RESTAURANT WORKSPACE";
  const isActive = (href: string) => {
    if (href.includes("#")) {
      const [path, hash] = href.split("#");
      return pathname === path && (typeof window !== "undefined" ? window.location.hash : activeHash) === "#" + hash;
    }
    return pathname === href || (href !== "/workspace" && pathname.startsWith(href + "/"));
  };

  // The Owner workspace already owns its full-featured collapsible sidebar.
  if (pathname === "/workspace") return null;

  return <>
    <button type="button" className="portal-sidebar-mobile-trigger" onClick={() => setMobileOpen(true)} aria-label="Open navigation" aria-expanded={mobileOpen}>
      <Menu size={19}/><span>Menu</span>
    </button>
    {mobileOpen && <button type="button" className="portal-sidebar-scrim" onClick={() => setMobileOpen(false)} aria-label="Close navigation"/>}
    <aside className={`portal-role-sidebar ${collapsed ? "is-collapsed" : ""} ${mobileOpen ? "is-open" : ""}`}>
      <div className="portal-role-brand">
        <span className="portal-role-mark">t.</span>
        {!collapsed && <span><strong>tapmenu<span>.</span></strong><small>{roleLabel}</small></span>}
        <button type="button" onClick={() => setCollapsed(value => !value)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"} className="portal-sidebar-collapse">{collapsed ? <ChevronRight size={16}/> : <ChevronLeft size={16}/>}</button>
        <button type="button" onClick={() => setMobileOpen(false)} aria-label="Close navigation" className="portal-sidebar-close"><X size={17}/></button>
      </div>
      <div className="portal-role-links">
        {!collapsed && <span className="portal-role-section-label">WORKSPACE</span>}
        {items.map(item => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return <Link key={item.href} href={item.href} title={item.label} aria-current={active ? "page" : undefined} className={active ? "active" : ""}>
            <Icon size={18}/>{!collapsed && <span>{item.label}</span>}
          </Link>;
        })}
      </div>
      <div className="portal-role-footer">
        <button type="button" onClick={() => void signOut()} disabled={signingOut}>
          {signingOut ? <LoaderCircle size={17} className="tm-spin"/> : <LogOut size={17}/>}
          {!collapsed && <span>{signingOut ? "Signing out…" : "Log out"}</span>}
        </button>
        {!collapsed && <small>Restaurant operations, in sync.</small>}
      </div>
    </aside>
    <nav className="portal-mobile-role-nav" aria-label="Workspace navigation">
      {items.slice(0, 4).map(item => {
        const Icon = item.icon;
        const active = isActive(item.href);
        return <Link key={item.href} href={item.href} className={active ? "active" : ""} aria-current={active ? "page" : undefined}><Icon size={18}/><span>{item.label}</span></Link>;
      })}
    </nav>
  </>;
}
