"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { BarChart3, ClipboardList, CreditCard, LayoutDashboard, BellRing, Package, QrCode, Settings2, ShieldCheck, Store, Users, UtensilsCrossed, Wallet } from "lucide-react";

const ownerItems = [
  { href: "/workspace", label: "Home", icon: LayoutDashboard },
  { href: "/orders", label: "Orders", icon: ClipboardList },
  { href: "/menu", label: "Menu", icon: UtensilsCrossed },
  { href: "/tables", label: "Tables", icon: QrCode },
  { href: "/analytics", label: "Insights", icon: BarChart3 },
];
const waiterItems = [
  { href: "/orders", label: "Orders", icon: ClipboardList },
  { href: "/tables", label: "Tables", icon: QrCode },
  { href: "/service-requests", label: "Requests", icon: BellRing },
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
  const items = isAdmin ? adminItems : isWaiter ? waiterItems : ownerItems;
  const desktopItems = isAdmin ? adminItems : isWaiter ? waiterItems : [...ownerItems.slice(0, 3), ...extraItems.filter(item => item.href !== "/analytics"), ...ownerItems.slice(3), { href: "/customers", label: "Customers", icon: Users }, { href: "/billing", label: "Billing", icon: Wallet }, { href: "/team", label: "Team", icon: Users }, { href: "/settings", label: "Settings", icon: Settings2 }];
  // Workspace owns its own five-item mobile dock; never render a second dock there.
  const hasNativeWorkspaceDock = pathname === "/workspace";
  const isActive = (href: string) => {
    if (href.includes("#")) return pathname === "/platform" && activeHash === href.slice(href.indexOf("#"));
    return pathname === href || (href !== "/workspace" && pathname.startsWith(href + "/"));
  };
  return (
    <>
      <nav className="portal-desktop-dock" aria-label={isAdmin ? "Platform navigation" : "Workspace shortcuts"}>
        {desktopItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return <Link key={item.href} href={item.href} title={item.label} aria-label={item.label} aria-current={active ? "page" : undefined} className={active ? "active" : ""}><Icon size={17}/><span>{item.label}</span></Link>;
        })}
      </nav>
      {!hasNativeWorkspaceDock && <nav className="portal-mobile-dock" aria-label={isAdmin ? "Platform navigation" : "Workspace navigation"}>
        {items.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return <Link key={item.href} href={item.href} title={item.label} aria-label={item.label} aria-current={active ? "page" : undefined} className={active ? "active" : ""}><Icon size={19} strokeWidth={active ? 2.3 : 1.8}/><span>{item.label}</span></Link>;
        })}
      </nav>}
    </>
  );
}
