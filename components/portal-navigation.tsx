"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { BarChart3, ChefHat, ClipboardList, CreditCard, LayoutDashboard, Package, QrCode, ShieldCheck, Store, UtensilsCrossed, Wallet } from "lucide-react";

const ownerItems = [
  { href: "/workspace", label: "Home", icon: LayoutDashboard },
  { href: "/orders", label: "Orders", icon: ClipboardList },
  { href: "/menu", label: "Menu", icon: UtensilsCrossed },
  { href: "/tables", label: "Tables", icon: QrCode },
  { href: "/kitchen", label: "Kitchen", icon: ChefHat },
];
const adminItems = [
  { href: "/platform#overview", label: "Overview", icon: LayoutDashboard },
  { href: "/platform#tenants", label: "Tenants", icon: Store },
  { href: "/platform#plans", label: "Plans", icon: CreditCard },
  { href: "/platform#payments", label: "Payments", icon: Wallet },
  { href: "/platform#admins", label: "Admins", icon: ShieldCheck },
];
const extraItems = [
  { href: "/analytics", label: "Insights", icon: BarChart3 },
  { href: "/inventory", label: "Stock", icon: Package },
];

export function PortalMobileNav() {
  const pathname = usePathname();
  const [activeHash, setActiveHash] = useState("#overview");
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(pathname.startsWith("/platform"));
  useEffect(() => {
    let active = true;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    void supabase.rpc("get_my_tapmenu_context").then(({ data, error }) => {
      if (active && !error) setIsPlatformAdmin(Boolean((data as { is_platform_admin?: boolean } | null)?.is_platform_admin));
    });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    const syncHash = () => setActiveHash(window.location.hash || "#overview");
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, []);
  const isAdmin = pathname.startsWith("/platform") || isPlatformAdmin;
  const items = isAdmin ? adminItems : ownerItems;
  const hasNativeWorkspaceDock = pathname === "/workspace" && !isAdmin;
  return (
    <>
      <nav className="portal-desktop-dock" aria-label={isAdmin ? "Platform navigation" : "Workspace shortcuts"}>
        {(isAdmin ? adminItems : [...ownerItems.slice(0, 3), ...extraItems, ...ownerItems.slice(3)]).map((item) => {
          const Icon = item.icon;
          const active = item.href.includes("#") ? pathname === "/platform" && activeHash === item.href.slice(item.href.indexOf("#")) : pathname === item.href || (item.href !== "/workspace" && pathname.startsWith(item.href + "/"));
          return <Link key={item.href} href={item.href} aria-label={item.label} aria-current={active ? "page" : undefined} className={active ? "active" : ""}><Icon size={17}/><span>{item.label}</span></Link>;
        })}
      </nav>
      {!hasNativeWorkspaceDock && <nav className="portal-mobile-dock" aria-label={isAdmin ? "Platform navigation" : "Workspace navigation"}>
        {items.map((item) => {
          const Icon = item.icon;
          const active = item.href.includes("#") ? pathname === "/platform" && activeHash === item.href.slice(item.href.indexOf("#")) : pathname === item.href || (item.href !== "/workspace" && pathname.startsWith(item.href + "/"));
          return <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={active ? "active" : ""}><Icon size={19} strokeWidth={active ? 2.3 : 1.8}/><span>{item.label}</span></Link>;
        })}
      </nav>}
    </>
  );
}
