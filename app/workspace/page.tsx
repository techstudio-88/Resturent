"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { motion } from "framer-motion";
import { Activity, AlertTriangle, Check, ArrowDownRight, ArrowUpRight, Bell, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, ClipboardList, Clock3, Command, CreditCard, Download, LayoutDashboard, LifeBuoy, Menu, MoreHorizontal, Package, Plus, QrCode, Search, Settings2, ShieldCheck, ShoppingBag, Sparkles, UtensilsCrossed, Users, WalletCards, X } from "lucide-react";
import { PortalMobileNav } from "@/components/portal-navigation";

const nav = [
  { label: "Workspace", items: [{ name: "Overview", icon: LayoutDashboard }, { name: "Live orders", icon: ClipboardList }, { name: "Floor & tables", icon: QrCode }] },
  { label: "Manage", items: [{ name: "Menu & catalog", icon: UtensilsCrossed }, { name: "Customers", icon: Users }, { name: "Inventory", icon: Package }, { name: "Subscription & billing", icon: WalletCards }] },
  { label: "Business", items: [{ name: "Analytics", icon: Activity }, { name: "Team & access", icon: ShieldCheck }, { name: "Settings", icon: Settings2 }] },
];
const quickLinks = [
  { label: "Workspace overview", path: "/workspace", hint: "Dashboard and daily briefing" },
  { label: "Live orders", path: "/orders", hint: "Track and manage incoming orders" },
  { label: "Menu & catalog", path: "/menu", hint: "Items, categories and availability" },
  { label: "Floor & tables", path: "/tables", hint: "Tables and QR codes" },
  { label: "Analytics", path: "/analytics", hint: "Revenue and performance" },
  { label: "Customers", path: "/customers", hint: "Guest directory" },
  { label: "Inventory", path: "/inventory", hint: "Stock and low-stock alerts" },
  { label: "Team & access", path: "/team", hint: "Staff and permissions" },
  { label: "Billing", path: "/billing", hint: "Plan and payment status" },
  { label: "Settings", path: "/settings", hint: "Restaurant preferences" },
];
type LiveOrder = { id: string; orderNo: number; table: string; items: string; amount: number; createdAt: string; status: string; paymentStatus: string; tableOrder: boolean };
type LowStockItem = { id:string; name:string; stock:number; low_stock_at:number; unit:string };
type BranchOption = { id:string; name:string };
type Membership = { restaurant_id: string; slug: string; name: string; status: string; role: string };
const currency = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format((paise || 0) / 100);
const statusTone = (status: string) => /ready|served|completed/i.test(status) ? "green" : /new|pending|placed/i.test(status) ? "rose" : /cancel|reject/i.test(status) ? "rose" : "amber";
const startOfTodayInZone = (timeZone: string, now: Date, dayOffset = 0) => {
  const localDate = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const [year, month, day] = localDate.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + dayOffset));
  const date = `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth()+1).padStart(2,"0")}-${String(shifted.getUTCDate()).padStart(2,"0")}`;
  const utcMidnight = Date.parse(`${date}T00:00:00Z`);
  const offsetAt = (instant: Date) => {
    const value = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" }).formatToParts(instant).find(part => part.type === "timeZoneName")?.value ?? "GMT+00:00";
    const match = value.match(/GMT([+-])(\d{2}):(\d{2})/);
    return match ? (match[1] === "+" ? 1 : -1) * (Number(match[2]) * 60 + Number(match[3])) : 0;
  };
  const firstOffset = offsetAt(new Date(utcMidnight));
  const localMidnightProbe = new Date(utcMidnight - firstOffset * 60000 + 30 * 60000);
  const actualOffset = offsetAt(localMidnightProbe);
  return new Date(utcMidnight - actualOffset * 60000).toISOString();
};
const hourInZone = (value: string, timeZone: string) => Number(new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hourCycle: "h23" }).format(new Date(value)));
const timeAgo = (value: string) => {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} hr ago` : new Date(value).toLocaleDateString("en-IN");
};

export default function DashboardPage() {
  const router = useRouter();
  const [authReady, setAuthReady] = useState(false);
  const [restaurant, setRestaurant] = useState<Membership | null>(null);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [branchFilter, setBranchFilter] = useState("all");
  const [profileName, setProfileName] = useState("Workspace member");
  const [liveOrders, setLiveOrders] = useState<LiveOrder[]>([]);
  const [todayOrders, setTodayOrders] = useState(0);
  const [todayRevenue, setTodayRevenue] = useState(0);
  const [paidOrderCount, setPaidOrderCount] = useState(0);
  const [averagePrepMinutes, setAveragePrepMinutes] = useState<number | null>(null);
  const [guestRating,setGuestRating]=useState<number|null>(null);
  const [guestFeedbackCount,setGuestFeedbackCount]=useState(0);
  const [clockNow,setClockNow]=useState(Date.now());
  const [todayReportRows, setTodayReportRows] = useState<Array<{order_no:number;status:string;payment_status:string;total_paise:number;table_code:string|null;created_at:string;branch_id:string|null}>>([]);
  const [activeQueueRows,setActiveQueueRows]=useState<Array<{status:string;created_at:string;payment_status:string;total_paise:number}>>([]);
  const [hourlyRevenue, setHourlyRevenue] = useState<number[]>(Array(24).fill(0));
  const [dineInOrders, setDineInOrders] = useState(0);
  const [takeawayOrders, setTakeawayOrders] = useState(0);
  const [tableCount, setTableCount] = useState<number | null>(null);
  const [lowStockItems, setLowStockItems] = useState<LowStockItem[]>([]);
  const [lowStockCount, setLowStockCount] = useState(0);
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [dashboardError, setDashboardError] = useState("");
  const [dashboardWarnings, setDashboardWarnings] = useState<string[]>([]);
  const [dashboardRealtimeStatus, setDashboardRealtimeStatus] = useState<"connecting"|"live"|"offline">("connecting");
  useEffect(()=>{const timer=window.setInterval(()=>setClockNow(Date.now()),30000);return()=>window.clearInterval(timer);},[]);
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
  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;
    let hasLoaded = false;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    let removeRealtime: (() => void) | null = null;
    async function loadWorkspace() {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) return;
      if (!hasLoaded) setDashboardLoading(true);
      setDashboardError("");
      setDashboardWarnings([]);
      const warn = (message: string) => setDashboardWarnings(current => current.includes(message) ? current : [...current, message]);
      const [{ data: context, error: contextError }, { data: authData }] = await Promise.all([
        supabase.rpc("get_my_tapmenu_context"),
        supabase.auth.getUser(),
      ]);
      if (cancelled) return;
      if (contextError) { setDashboardError(contextError.message); setDashboardLoading(false); return; }
      const ctx = (context ?? {}) as { disabled?: boolean; is_platform_admin?: boolean; memberships?: Membership[] };
      if (ctx.disabled) { setDashboardError("This account is disabled. Please contact your workspace administrator."); setDashboardLoading(false); return; }
      const memberships = Array.isArray(ctx.memberships) ? ctx.memberships : [];
      const selected = memberships[0] ?? null;
      if (selected && !["owner","manager"].includes(selected.role)) {
        const roleDestination: Record<string,string> = {
          kitchen: "/kitchen",
          waiter: "/waiter",
          cashier: "/cashier",
        };
        router.replace(roleDestination[selected.role] ?? "/login");
        return;
      }
      setRestaurant(selected);
      const displayName = authData.user?.user_metadata?.display_name || authData.user?.email?.split("@")[0] || "Workspace member";
      setProfileName(String(displayName));
      if (!selected) {
        if (ctx.is_platform_admin) { router.replace("/platform"); return; }
        if (memberships.length === 0) { router.replace("/onboarding"); return; }
        setDashboardError("No active restaurant workspace is linked to this account yet.");
        setDashboardLoading(false);
        return;
      }
      if (selected.status === "suspended") { router.replace("/billing?workspace=suspended"); return; }
      if (!removeRealtime) {
        setDashboardRealtimeStatus("connecting");
        let refreshChannel: ReturnType<typeof supabase.channel> | null = null;
        const scheduleRefresh = () => {
          if (refreshTimer) clearTimeout(refreshTimer);
          refreshTimer = setTimeout(() => { void loadWorkspace(); }, 220);
        };
        refreshChannel = supabase.channel(`dashboard-live-${selected.restaurant_id}`)
          .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `restaurant_id=eq.${selected.restaurant_id}` }, scheduleRefresh)
          .on("postgres_changes", { event: "*", schema: "public", table: "order_items", filter: `restaurant_id=eq.${selected.restaurant_id}` }, scheduleRefresh)
          .on("postgres_changes", { event: "*", schema: "public", table: "tables", filter: `restaurant_id=eq.${selected.restaurant_id}` }, scheduleRefresh)
          .on("postgres_changes", { event: "*", schema: "public", table: "inventory_items", filter: `restaurant_id=eq.${selected.restaurant_id}` }, scheduleRefresh)
          .subscribe(status => setDashboardRealtimeStatus(status === "SUBSCRIBED" ? "live" : status === "CHANNEL_ERROR" || status === "TIMED_OUT" ? "offline" : "connecting"));
        removeRealtime = () => {
          if (refreshTimer) clearTimeout(refreshTimer);
          if (refreshChannel) void supabase.removeChannel(refreshChannel);
        };
      }
      const { data: restaurantConfig } = await supabase.from("restaurants").select("timezone").eq("id", selected.restaurant_id).maybeSingle();
      const restaurantTimeZone = restaurantConfig?.timezone || "Asia/Kolkata";
      const { data: branchRows, error: branchError } = await supabase.from("branches").select("id,name").eq("restaurant_id", selected.restaurant_id).order("name");
      if (cancelled) return;
      if (branchError) { setDashboardError(branchError.message); setDashboardLoading(false); return; }
      setBranches((branchRows ?? []) as BranchOption[]);
      const now = new Date();
      const start = startOfTodayInZone(restaurantTimeZone, now);
      const end = startOfTodayInZone(restaurantTimeZone, now, 1);
      const { data: rows, error: ordersError } = await supabase.from("orders")
        .select("id,order_no,status,total_paise,table_code,table_id,created_at,payment_status,branch_id")
        .eq("restaurant_id", selected.restaurant_id)
        .gte("created_at", start)
        .lt("created_at", end)
        .order("created_at", { ascending: false });
      if (cancelled) return;
      if (ordersError) { setDashboardError(ordersError.message); setDashboardLoading(false); return; }
      const allOrders = (rows ?? []).filter(row => branchFilter === "all" || (branchFilter === "unassigned" ? !row.branch_id : row.branch_id === branchFilter));
      const {data:queueRows,error:queueError}=await supabase.from("orders").select("status,created_at,payment_status,total_paise,branch_id").eq("restaurant_id",selected.restaurant_id).not("status","in",'("completed","cancelled","rejected")').order("created_at",{ascending:true}).limit(200);
      if(cancelled)return;
      if(queueError)warn("Live order queue could not be loaded; overdue and payment follow-up counts may be incomplete.");
      setActiveQueueRows((queueRows??[]).filter(row=>branchFilter==="all"||(branchFilter==="unassigned"?!row.branch_id:row.branch_id===branchFilter)).map(row=>({status:row.status,created_at:row.created_at,payment_status:row.payment_status,total_paise:Number(row.total_paise||0)})));
      const {data:feedbackRows,error:feedbackError}=await supabase.from("customer_feedback").select("rating,order_id").eq("restaurant_id",selected.restaurant_id).gte("created_at",start).lt("created_at",end);
      if(cancelled)return;
      if(feedbackError)warn("Guest feedback could not be loaded; satisfaction metrics are incomplete.");
      const feedbackOrderIds=[...new Set((feedbackRows??[]).map(row=>row.order_id).filter((id):id is string=>Boolean(id)))];
      const {data:feedbackOrders,error:feedbackOrdersError}=branchFilter==="all"||feedbackOrderIds.length===0?{data:[],error:null} : await supabase.from("orders").select("id,branch_id").eq("restaurant_id",selected.restaurant_id).in("id",feedbackOrderIds);
      if(cancelled)return;
      if(feedbackOrdersError)warn("Branch attribution for guest feedback could not be loaded.");
      const feedbackBranchByOrder=new Map((feedbackOrders??[]).map(order=>[order.id,order.branch_id]));
      const scopedFeedback=(feedbackRows??[]).filter(row=>branchFilter==="all"||(!!row.order_id&&(branchFilter==="unassigned"?feedbackBranchByOrder.get(row.order_id)===null:feedbackBranchByOrder.get(row.order_id)===branchFilter)));
      setGuestFeedbackCount(scopedFeedback.length);
      setGuestRating(scopedFeedback.length?scopedFeedback.reduce((sum,row)=>sum+Number(row.rating||0),0)/scopedFeedback.length:null);
      setAveragePrepMinutes(null);
      if (allOrders.length) {
        const { data: prepRows, error: prepError } = await supabase.from("kitchen_order_items")
          .select("order_id,started_at,ready_at")
          .eq("restaurant_id", selected.restaurant_id)
          .in("order_id", allOrders.map(row => row.id))
          .not("started_at", "is", null)
          .not("ready_at", "is", null);
        if (cancelled) return;
        if (prepError) warn("Kitchen preparation timings could not be loaded.");
        const ticketTimes = new Map<string, { start: number; end: number }>();
        (prepRows ?? []).forEach(row => {
          const startAt = Date.parse(row.started_at ?? "");
          const readyAt = Date.parse(row.ready_at ?? "");
          if (!Number.isFinite(startAt) || !Number.isFinite(readyAt) || readyAt <= startAt) return;
          const current = ticketTimes.get(row.order_id);
          ticketTimes.set(row.order_id, {
            start: current ? Math.min(current.start, startAt) : startAt,
            end: current ? Math.max(current.end, readyAt) : readyAt,
          });
        });
        const durations = [...ticketTimes.values()].map(ticket => (ticket.end - ticket.start) / 60000).filter(minutes => minutes > 0 && minutes <= 24 * 60);
        setAveragePrepMinutes(durations.length ? Math.round(durations.reduce((sum, minutes) => sum + minutes, 0) / durations.length) : null);
      }
      setTodayOrders(allOrders.length);
      setTodayReportRows(allOrders.map(row => ({ order_no: Number(row.order_no), status: row.status, payment_status: row.payment_status, total_paise: row.total_paise || 0, table_code: row.table_code, created_at: row.created_at, branch_id: row.branch_id })));
      const paidOrders = allOrders.filter(row => row.payment_status === "paid" && !["cancelled", "rejected"].includes(row.status));
      setPaidOrderCount(paidOrders.length);
      setTodayRevenue(paidOrders.reduce((sum, row) => sum + (row.total_paise || 0), 0));
      const buckets = Array(24).fill(0) as number[];
      let dineIn = 0;
      paidOrders.forEach(row => { buckets[hourInZone(row.created_at, restaurantTimeZone)] += (row.total_paise || 0) / 100; });
      allOrders.forEach(row => { if (row.table_id) dineIn += 1; });
      setHourlyRevenue(buckets);
      setDineInOrders(dineIn);
      setTakeawayOrders(allOrders.length - dineIn);
      const recent = allOrders.slice(0, 5);
      const ids = recent.map(row => row.id);
      const { data: itemRows, error: itemRowsError } = ids.length ? await supabase.from("order_items").select("order_id,name_snapshot,quantity").in("order_id", ids) : { data: [], error: null };
      if (cancelled) return;
      if (itemRowsError) warn("Recent order item details could not be loaded.");
      const itemsByOrder = new Map<string, string[]>();
      (itemRows ?? []).forEach(item => {
        const list = itemsByOrder.get(item.order_id) ?? [];
        list.push(`${item.quantity}× ${item.name_snapshot}`);
        itemsByOrder.set(item.order_id, list);
      });
      setLiveOrders(recent.map(row => ({
        id: row.id, orderNo: Number(row.order_no), table: row.table_code ? `Table ${row.table_code}` : "Takeaway",
        items: (itemsByOrder.get(row.id) ?? []).join(", ") || "Items unavailable",
        amount: row.total_paise || 0, createdAt: row.created_at, status: row.status,
        paymentStatus: row.payment_status, tableOrder: Boolean(row.table_id),
      })));
      let tableCountQuery = supabase.from("tables").select("id", { count: "exact", head: true }).eq("restaurant_id", selected.restaurant_id);
      if (branchFilter === "unassigned") tableCountQuery = tableCountQuery.is("branch_id", null);
      else if (branchFilter !== "all") tableCountQuery = tableCountQuery.eq("branch_id", branchFilter);
      const { count: totalTables, error: tableCountError } = await tableCountQuery;
      if (cancelled) return;
      if (tableCountError) { warn("Table count could not be loaded."); setTableCount(null); }
      else setTableCount(totalTables ?? 0);
      const { data: stockRows, error: stockError } = await supabase.from("inventory_items")
        .select("id,name,stock,low_stock_at,unit").eq("restaurant_id", selected.restaurant_id).eq("active", true);
      if (cancelled) return;
      if (stockError) {
        warn("Inventory levels could not be loaded; low-stock status is unknown.");
        setLowStockCount(0);
        setLowStockItems([]);
      } else {
        const lowItems = ((stockRows ?? []) as LowStockItem[]).filter(item => Number(item.stock) <= Number(item.low_stock_at))
          .sort((a,b) => Number(a.stock)-Number(b.stock));
        setLowStockCount(lowItems.length);
        setLowStockItems(lowItems.slice(0,5));
      }

      setDashboardLoading(false);
      hasLoaded = true;
    }
    loadWorkspace().catch(error => {
      if (!cancelled) { setDashboardError(error instanceof Error ? error.message : "Unable to load workspace data."); setDashboardLoading(false); }
    });
    return () => { cancelled = true; removeRealtime?.(); };
  }, [authReady, branchFilter]);
  const [active, setActive] = useState("Overview");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [notice, setNotice] = useState(false);
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setSearchOpen(true); }
      if (event.key === "Escape") { setSearchOpen(false); setWorkspaceMenuOpen(false); }
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, []);
  const filteredQuickLinks = quickLinks.filter(item => `${item.label} ${item.hint}`.toLowerCase().includes(searchQuery.trim().toLowerCase()));
  function exportDailyReport() {
    const safe = (value: string | number) => {
      const raw = String(value).replace(/[\r\n]+/g, " ");
      const protectedValue = /^[=+@\-]/.test(raw) ? `'${raw}` : raw;
      return `"${protectedValue.replace(/"/g, '""')}"`;
    };
    const rows = [["Order #", "Table", "Branch", "Status", "Payment", "Total INR", "Created at"],
      ...todayReportRows.map(row => [row.order_no, row.table_code || "Takeaway", row.branch_id ? (branches.find(branch => branch.id === row.branch_id)?.name ?? "Other branch") : "Unassigned", row.status, row.payment_status, (row.total_paise / 100).toFixed(2), new Date(row.created_at).toISOString()])];
    const csv = rows.map(row => row.map(safe).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url; link.download = `tapmenu-daily-report-${new Date().toISOString().slice(0, 10)}.csv`; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const averageOrder = paidOrderCount ? todayRevenue / paidOrderCount : 0;
  const overdueQueueRows=activeQueueRows.filter(row=>Date.parse(row.created_at)<=clockNow-20*60*1000);
  const unpaidQueueRows=activeQueueRows.filter(row=>row.payment_status!=="paid");
  const oldestActiveMinutes=activeQueueRows.length?Math.max(0,Math.floor((clockNow-Date.parse(activeQueueRows[0].created_at))/60000)):0;
  const chartMax = Math.max(1, ...hourlyRevenue);
  const revenueChart = hourlyRevenue.map(value => Math.max(4, Math.round(value / chartMax * 100)));
  const greeting = useMemo(() => new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long" }).format(new Date()), []);
  if (!authReady) return <main className="auth-loading"><div className="auth-loading-mark">t.</div><span>Opening your workspace…</span></main>;
  return <main className={`app-shell ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
    <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
      <div className="brand-row"><div className="brand-mark"><UtensilsCrossed size={19}/></div><div><div className="brand-name">tapmenu<span>.</span></div><div className="brand-caption">RESTAURANT OS</div></div><button type="button" className="sidebar-collapse" onClick={()=>setSidebarCollapsed(value=>!value)} aria-label={sidebarCollapsed?"Expand sidebar":"Collapse sidebar"} title={sidebarCollapsed?"Expand sidebar":"Collapse sidebar"}>{sidebarCollapsed?<ChevronRight size={16}/>:<ChevronLeft size={16}/>}</button><button className="icon-btn mobile-close" onClick={()=>setMobileOpen(false)} aria-label="Close menu"><X size={18}/></button></div>
      <div className="workspace-switch-wrap">
        <button className="workspace-switch" type="button" onClick={()=>setWorkspaceMenuOpen(value=>!value)} aria-expanded={workspaceMenuOpen} aria-haspopup="menu">
          <div className="restaurant-avatar">{(restaurant?.name ?? "T").slice(0,1).toUpperCase()}</div>
          <div className="workspace-copy"><strong>{restaurant?.name ?? "TapMenu workspace"}</strong><span>{branchFilter==="all"?"All branches":branches.find(branch=>branch.id===branchFilter)?.name ?? "Selected branch"}</span></div>
          <ChevronDown size={15}/>
        </button>
        {workspaceMenuOpen&&<div className="workspace-switch-menu" role="menu" aria-label="Choose branch">
          <button type="button" role="menuitem" className={branchFilter==="all"?"selected":""} onClick={()=>{setBranchFilter("all");setWorkspaceMenuOpen(false)}}><span>All branches</span>{branchFilter==="all"&&<Check size={14}/>}</button>
          {branches.map(branch=><button type="button" role="menuitem" key={branch.id} className={branchFilter===branch.id?"selected":""} onClick={()=>{setBranchFilter(branch.id);setWorkspaceMenuOpen(false)}}><span>{branch.name}</span>{branchFilter===branch.id&&<Check size={14}/>}</button>)}
          {branches.length===0&&<p>No additional branches available</p>}
        </div>}
      </div>
      <div className="nav-scroll">{nav.map((group)=><section className="nav-group" key={group.label}><p className="nav-label">{group.label}</p>{group.items.map((item)=>{const Icon=item.icon;return <button key={item.name} onClick={()=>{if(item.name==="Menu & catalog"){router.push("/menu");}else if(item.name==="Live orders"){router.push("/orders");}else if(item.name==="Floor & tables"){router.push("/tables");}else if(item.name==="Subscription & billing"){router.push("/billing");}else if(item.name==="Settings"){router.push("/settings");}else if(item.name==="Analytics"){router.push("/analytics");}else if(item.name==="Inventory"){router.push("/inventory");}else if(item.name==="Team & access"){router.push("/team");}else if(item.name==="Customers"){router.push("/customers");}else{setActive(item.name);}setMobileOpen(false)}} className={`nav-item ${active===item.name?"active":""}`}><Icon size={17} strokeWidth={1.8}/><span>{item.name}</span></button>})}</section>)}</div>
      <div className="sidebar-bottom"><div className="plan-card"><div className="plan-icon"><Sparkles size={15}/></div><div><strong>Restaurant workspace</strong><span>Manage your daily operations</span></div><span className="plan-card-status">LIVE</span></div><div className="profile-row"><div className="profile-avatar">{profileName.slice(0,2).toUpperCase()}</div><div className="profile-copy"><strong>{profileName}</strong><span>{restaurant?.role ?? "Workspace member"}</span></div></div></div>
    </aside>
    {mobileOpen&&<button className="mobile-scrim" onClick={()=>setMobileOpen(false)} aria-label="Close navigation"/>}
    <section className="main-area">
      <header className="topbar"><div className="topbar-left"><button className="icon-btn mobile-menu" onClick={()=>setMobileOpen(true)} aria-label="Open menu"><Menu size={19}/></button><div className="breadcrumb">Workspace <ChevronRight size={14}/> <strong>{active}</strong></div></div><div className="topbar-actions"><button className="search-box" type="button" onClick={()=>setSearchOpen(true)} aria-label="Search workspace (Control or Command K)"><Search size={16}/><span>Search anything...</span><kbd>⌘ K</kbd></button><button className="icon-btn notification-btn" onClick={()=>setNotice(!notice)} aria-label="Notifications"><Bell size={18}/><i/></button><div className="top-divider"/><button className="top-avatar" title="Sign out" onClick={async()=>{const supabase=getSupabaseBrowserClient();await supabase?.auth.signOut();router.replace("/login");}}>{profileName.slice(0,2).toUpperCase()}</button></div></header>
      {notice&&<div className="notice-pop"><strong>You’re all caught up</strong><span>New order alerts will appear here.</span></div>}
      {searchOpen&&<div className="workspace-search-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)setSearchOpen(false)}} role="presentation">
        <section className="workspace-search-dialog" role="dialog" aria-modal="true" aria-label="Search workspace">
          <div className="workspace-search-input"><Search size={18}/><input autoFocus value={searchQuery} onChange={event=>setSearchQuery(event.target.value)} onKeyDown={event=>{if(event.key==="Enter"&&filteredQuickLinks[0]){router.push(filteredQuickLinks[0].path);setSearchOpen(false);setSearchQuery("");}}} placeholder="Search orders, menu, tables, reports…" /><kbd>ESC</kbd><button type="button" onClick={()=>setSearchOpen(false)} aria-label="Close search"><X size={17}/></button></div>
          <p className="workspace-search-label">QUICK NAVIGATION</p>
          <div className="workspace-search-results">{filteredQuickLinks.map(item=><button type="button" key={item.path} onClick={()=>{router.push(item.path);setSearchOpen(false);setSearchQuery("");}}><span><strong>{item.label}</strong><small>{item.hint}</small></span><ChevronRight size={16}/></button>)}
          {filteredQuickLinks.length===0&&<p className="workspace-search-empty">No matching workspace pages found.</p>}</div>
          <footer><span><kbd>↵</kbd> Open first result</span><span><kbd>⌘ K</kbd> Toggle search</span></footer>
        </section>
      </div>}
      <div className="content-wrap workspace-overview"><div className="page-heading"><div><div className="eyebrow"><span className="live-dot"/> LIVE WORKSPACE <span className="eyebrow-sep">/</span> {greeting}</div><h1>Good evening<span>,</span> let’s grow.</h1><p>{restaurant ? `Here’s what’s happening at ${restaurant.name} today.` : "Your restaurant workspace overview."}</p></div><div className="heading-actions"><label className="dashboard-branch-filter">Branch<select value={branchFilter} onChange={event=>setBranchFilter(event.target.value)}><option value="all">All branches</option>{branches.map(branch=><option key={branch.id} value={branch.id}>{branch.name}</option>)}<option value="unassigned">Unassigned</option></select></label><button className="secondary-btn" onClick={exportDailyReport} disabled={dashboardLoading||todayReportRows.length===0}><Download size={15}/> Export report</button><button className="primary-btn" onClick={()=>router.push("/tables")}><Plus size={17}/> Manage QR tables</button></div></div>
      <motion.div className="hero-strip" initial={{opacity:0,y:22,scale:.985}} animate={{opacity:1,y:0,scale:1}} transition={{duration:.65,ease:[.22,1,.36,1]}}><div className="hero-copy"><div className="hero-kicker"><Sparkles size={13}/> YOUR DAILY BRIEFING <span className="hero-live-chip"><i/> {dashboardWarnings.length?"PARTIAL DATA":dashboardRealtimeStatus==="live"?"LIVE SYNC":dashboardRealtimeStatus==="offline"?"SYNC OFFLINE":"CONNECTING"}</span></div><h2>Your workspace, <em>in sync.</em></h2><p>{dashboardLoading ? "Syncing your restaurant data…" : `${todayOrders} orders recorded today. Figures below are loaded from your workspace database.`}</p></div><div className="hero-stats"><div><span>Service health</span><strong><i className="health-dot"/> {dashboardLoading ? "Syncing" : dashboardError ? "Needs attention" : dashboardWarnings.length ? "Partial data" : dashboardRealtimeStatus==="offline" ? "Sync offline" : "Connected"}</strong></div><div><span>Avg. prep time</span><strong>{averagePrepMinutes===null?"—":averagePrepMinutes} <small>min</small></strong></div><div><span>Guest satisfaction</span><strong>{guestRating===null?"—":guestRating.toFixed(1)+" / 5"} <small>{guestFeedbackCount?`${guestFeedbackCount} reviews`:"no reviews"}</small></strong></div></div><div className="hero-orb orb-one"/><div className="hero-orb orb-two"/><div className="hero-glint" aria-hidden="true"/><div className="hero-live-badge"><span className="hero-live-ping"/> {dashboardRealtimeStatus==="live"&&!dashboardWarnings.length?"LIVE NOW":dashboardRealtimeStatus==="offline"?"SYNC OFFLINE":"CHECKING DATA"}</div></motion.div>
      <section className="workspace-quick-actions" aria-label="Quick workspace actions"><div className="quick-actions-heading"><div><span className="quick-actions-kicker"><Sparkles size={12}/> MAKE IT HAPPEN</span><h3>Quick actions</h3><p>Your most-used tools, one tap away</p></div><span className="quick-actions-caption"><Activity size={13}/> Workspace shortcuts</span></div><div className="quick-actions-grid">{[{title:"Manage orders",description:"Review new and active orders",label:"ORDER DESK",icon:ClipboardList,path:"/orders",tone:"rose"},{title:"Update menu",description:"Add dishes, prices and photos",label:"MENU STUDIO",icon:UtensilsCrossed,path:"/menu",tone:"gold"},{title:"QR & tables",description:"Organise your dining floor",label:"FLOOR PLAN",icon:QrCode,path:"/tables",tone:"violet"}].map((item,index)=>{const Icon=item.icon;return <motion.button type="button" key={item.path} className={`quick-action-card ${item.tone}`} onClick={()=>router.push(item.path)} initial={{opacity:0,y:18}} animate={{opacity:1,y:0}} transition={{delay:.12+index*.075,duration:.42}} whileHover={{y:-5,scale:1.015}} whileTap={{scale:.975}}><span className="quick-action-icon"><Icon size={19}/></span><span className="quick-action-copy"><small>{item.label}</small><strong>{item.title}</strong><em>{item.description}</em></span><span className="quick-action-arrow"><ArrowUpRight size={16}/></span><i className="quick-action-orbit" aria-hidden="true"/></motion.button>})}</div></section>
      {restaurant?.role==="manager" && <motion.section className="manager-focus-panel" initial={{opacity:0,y:16}} animate={{opacity:1,y:0}} transition={{duration:.45}}><div className="manager-focus-head"><div><span>MANAGER CONTROL CENTER</span><h3>Shift priorities</h3><p>Quick operational checks that need your attention right now.</p></div><span className="manager-focus-live"><i/> LIVE</span></div><div className="manager-focus-grid">{[{label:"Delayed orders",value:dashboardLoading?"—":String(overdueQueueRows.length),hint:"Review kitchen queue",path:"/orders",tone:"rose",icon:Clock3},{label:"Open orders",value:dashboardLoading?"—":String(activeQueueRows.length),hint:"Coordinate service team",path:"/orders",tone:"gold",icon:ClipboardList},{label:"Low stock",value:dashboardLoading?"—":String(lowStockCount),hint:"Create a stock request",path:"/inventory",tone:"green",icon:Package},{label:"Payment follow-up",value:dashboardLoading?"—":String(unpaidQueueRows.length),hint:"Coordinate with cashier",path:"/cashier",tone:"violet",icon:WalletCards}].map((item,index)=>{const Icon=item.icon;return <motion.button type="button" key={item.label} className={`manager-focus-card ${item.tone}`} onClick={()=>router.push(item.path)} initial={{opacity:0,y:10}} animate={{opacity:1,y:0}} transition={{delay:index*.06}} whileHover={{y:-3}} whileTap={{scale:.98}}><span className="manager-focus-icon"><Icon size={17}/></span><span className="manager-focus-copy"><small>{item.label}</small><strong>{item.value}</strong><em>{item.hint}</em></span><ArrowUpRight size={15}/></motion.button>})}</div></motion.section>}
      <div className="section-row"><div><h3>Today at a glance</h3><p>Your restaurant’s key performance indicators</p></div><div className="date-select"><CalendarDays size={15}/>Today · restaurant local time</div></div>
      <div className="metric-grid">{[{label:"Paid revenue",value:dashboardLoading?"—":currency(todayRevenue),change:"Live",up:true,icon:WalletCards,foot:"paid today",color:"violet"},{label:"Total orders",value:dashboardLoading?"—":String(todayOrders),change:"Live",up:true,icon:ShoppingBag,foot:"today",color:"orange"},{label:"Avg. paid order",value:dashboardLoading?"—":currency(averageOrder),change:"Live",up:true,icon:CreditCard,foot:`${paidOrderCount} paid orders`,color:"blue"},{label:"Tables",value:dashboardLoading?"—":String(tableCount ?? "—"),change:"Live",up:true,icon:Users,foot:"configured",color:"green"}].map((m,i)=>{const Icon=m.icon;return <motion.article initial={{opacity:0,y:14}} animate={{opacity:1,y:0}} transition={{delay:i*.07,duration:.4}} className="metric-card" key={m.label}><div className="metric-top"><span>{m.label}</span><div className={`metric-icon ${m.color}`}><Icon size={17}/></div></div><div className="metric-value">{m.value}</div><div className="metric-bottom"><span className={`trend ${m.up?"positive":"negative"}`}>{m.up?<ArrowUpRight size={14}/>:<ArrowDownRight size={14}/>} {m.change}</span><span>{m.foot}</span></div><div className={`metric-spark ${m.color}`}><span style={{height:`${48+i*7}%`}}/><span style={{height:`${68-i*4}%`}}/><span style={{height:`${56+i*6}%`}}/><span style={{height:`${82-i*5}%`}}/><span style={{height:`${63+i*3}%`}}/><span style={{height:`${92-i*4}%`}}/></div></motion.article>})}</div>
      <section className="panel dashboard-ops-panel"><div className="panel-head"><div><h3>Operations pulse</h3><p>Current active orders · branch-aware and refreshed live</p></div><button className="view-all" onClick={()=>router.push("/orders")}>Open order desk <ChevronRight size={15}/></button></div><div className="dashboard-ops-grid"><article><span>ACTIVE ORDERS</span><strong>{dashboardLoading?"—":activeQueueRows.length}</strong><small>Not completed or cancelled</small></article><article><span>WAITING 20M+</span><strong className={overdueQueueRows.length?"ops-warning":""}>{dashboardLoading?"—":overdueQueueRows.length}</strong><small>Oldest active · {activeQueueRows.length?`${Math.floor(oldestActiveMinutes/60)}h ${oldestActiveMinutes%60}m`:"—"}</small></article><article><span>PAYMENT DUE</span><strong>{dashboardLoading?"—":unpaidQueueRows.length}</strong><small>{currency(unpaidQueueRows.reduce((sum,row)=>sum+row.total_paise,0))} pending collection</small></article></div></section>
      <div className="dashboard-grid"><section className="panel revenue-panel"><div className="panel-head"><div><h3>Revenue overview</h3><p>Confirmed payments only · restaurant local time</p></div><button className="subtle-select">Today <ChevronDown size={13}/></button></div><div className="chart-summary"><strong>{dashboardLoading ? "—" : currency(todayRevenue)}</strong><span className="trend positive"><Activity size={14}/> LIVE</span><small>paid orders today</small></div><div className="chart-area" aria-busy={dashboardLoading}>
        {dashboardLoading ? <div className="dashboard-chart-skeleton"><div className="chart-skeleton-labels"><i/><i/><i/><i/></div><div className="chart-skeleton-plot"><i/><i/><i/><i/><i/><span/></div></div> :
          todayRevenue===0 ? <div className="dashboard-chart-empty"><Activity size={22}/><strong>No paid revenue recorded today</strong><span>The hourly trend will appear here after the first confirmed payment.</span></div> :
          <><div className="chart-y"><span>₹10k</span><span>₹7.5k</span><span>₹5k</span><span>₹2.5k</span><span>₹0</span></div><div className="chart-main"><div className="chart-gridlines"><i/><i/><i/><i/><i/></div><svg viewBox="0 0 720 190" preserveAspectRatio="none" className="revenue-chart"><defs><linearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#a62d49" stopOpacity=".22"/><stop offset="100%" stopColor="#a62d49" stopOpacity="0"/></linearGradient></defs><path d={`M ${revenueChart.map((v,i)=>`${i*31.3},${180-v*1.55}`).join(" L ")} L 720 190 L 0 190 Z`} fill="url(#chartFill)"/><polyline points={revenueChart.map((v,i)=>`${i*31.3},${180-v*1.55}`).join(" ")} fill="none" stroke="#a62d49" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/></svg><div className="chart-x"><span>12 AM</span><span>4 AM</span><span>8 AM</span><span>12 PM</span><span>4 PM</span><span>8 PM</span><span>11 PM</span></div></div></>}
      </div></section>
      <section className="panel channel-panel"><div className="panel-head"><div><h3>Order channels</h3><p>Where your guests order from</p></div><button className="more-btn"><MoreHorizontal size={18}/></button></div><div className="donut-wrap"><div className="donut" style={{background:`conic-gradient(#873047 0 ${todayOrders ? dineInOrders/todayOrders*100 : 0}%,#dba978 ${todayOrders ? dineInOrders/todayOrders*100 : 0}% 100%)`}}><div><strong>{todayOrders}</strong><span>Today</span></div></div></div><div className="channel-legend"><div><i className="legend-dot qr"/><span>QR dine-in</span><strong>{dineInOrders} <small>{todayOrders ? Math.round(dineInOrders/todayOrders*100) : 0}%</small></strong></div><div><i className="legend-dot takeaway"/><span>Takeaway</span><strong>{takeawayOrders} <small>{todayOrders ? Math.round(takeawayOrders/todayOrders*100) : 0}%</small></strong></div><div><i className="legend-dot online"/><span>Other</span><strong>0 <small>0%</small></strong></div></div></section></div>
      {dashboardWarnings.length>0&&<section role="status" aria-live="polite" style={{margin:"18px 0",padding:"14px 16px",border:"1px solid #e8c99d",borderRadius:13,background:"#fff9ef",color:"#694b26"}}><strong style={{fontSize:12}}>Some dashboard data is unavailable</strong><p style={{fontSize:10,lineHeight:1.6,margin:"5px 0 8px"}}>The dashboard is showing the data it could retrieve. Check these sections before relying on the totals:</p><ul style={{margin:0,paddingLeft:18,fontSize:10,lineHeight:1.7}}>{dashboardWarnings.map(message=><li key={message}>{message}</li>)}</ul></section>}
      <section className="panel dashboard-stock-panel"><div className="panel-head"><div><h3><AlertTriangle size={16}/> Low stock watch <span className="stock-count-pill">{lowStockCount}</span></h3><p>Restaurant-wide inventory · active ingredients at or below reorder level</p></div><button className="view-all" onClick={()=>router.push("/inventory")}>Open inventory <ChevronRight size={15}/></button></div>
        {dashboardLoading?<div className="empty-orders">Checking stock levels…</div>:dashboardWarnings.some(message=>message.startsWith("Inventory levels"))?<div className="empty-orders">Inventory data unavailable. Open inventory to retry.</div>:lowStockItems.length===0?<div className="dashboard-stock-clear"><span>All active stock is above its reorder level.</span></div>:<div className="dashboard-stock-list">{lowStockItems.map(item=><div key={item.id}><span><strong>{item.name}</strong><small>Reorder at {Number(item.low_stock_at).toLocaleString("en-IN")} {item.unit}</small></span><b>{Number(item.stock).toLocaleString("en-IN")} {item.unit}</b></div>)}</div>}
      </section>
      <section aria-label="Owner action centre" style={{margin:"18px 0",padding:18,border:"1px solid #eadfe2",borderRadius:16,background:"linear-gradient(135deg,#fff 0%,#fbf5f1 100%)"}}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap",marginBottom:13}}><div><span style={{fontSize:9,fontWeight:900,letterSpacing:1.3,color:"#a05a70"}}>OWNER WORKFLOW</span><h3 style={{margin:"5px 0",fontSize:17,color:"#35232c"}}>Today’s action centre</h3><p style={{margin:0,fontSize:10,color:"#8d7d83"}}>Prioritised follow-ups based on the latest restaurant records.</p></div><button type="button" className="view-all" onClick={()=>router.push("/analytics")}>Open business insights <ChevronRight size={14}/></button></div><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:10}}><article style={{padding:13,border:"1px solid #f0e5e7",borderRadius:12,background:"#fff"}}><span style={{fontSize:9,color:"#987d87",fontWeight:800}}>OVERDUE ORDERS</span><strong style={{display:"block",fontSize:23,color:overdueQueueRows.length?"#a43b35":"#35232c",marginTop:5}}>{dashboardLoading||dashboardWarnings.some(message=>message.startsWith("Live order queue"))?"—":overdueQueueRows.length}</strong><p style={{fontSize:10,color:"#8b7c82",margin:"4px 0 10px"}}>{dashboardWarnings.some(message=>message.startsWith("Live order queue"))?"Queue data unavailable":overdueQueueRows.length?"Review orders waiting more than 20 minutes":"No overdue active orders detected"}</p><button type="button" className="view-all" onClick={()=>router.push("/orders")}>Review order desk <ChevronRight size={13}/></button></article><article style={{padding:13,border:"1px solid #f0e5e7",borderRadius:12,background:"#fff"}}><span style={{fontSize:9,color:"#987d87",fontWeight:800}}>PAYMENT FOLLOW-UP</span><strong style={{display:"block",fontSize:23,color:unpaidQueueRows.length?"#9a642a":"#35232c",marginTop:5}}>{dashboardLoading||dashboardWarnings.some(message=>message.startsWith("Live order queue"))?"—":unpaidQueueRows.length}</strong><p style={{fontSize:10,color:"#8b7c82",margin:"4px 0 10px"}}>{dashboardWarnings.some(message=>message.startsWith("Live order queue"))?"Queue data unavailable":currency(unpaidQueueRows.reduce((sum,row)=>sum+row.total_paise,0))+" due on active orders"}</p><button type="button" className="view-all" onClick={()=>router.push("/orders")}>Collect pending bills <ChevronRight size={13}/></button></article><article style={{padding:13,border:"1px solid #f0e5e7",borderRadius:12,background:"#fff"}}><span style={{fontSize:9,color:"#987d87",fontWeight:800}}>LOW-STOCK ITEMS</span><strong style={{display:"block",fontSize:23,color:lowStockCount?"#a43b35":"#35232c",marginTop:5}}>{dashboardLoading||dashboardWarnings.some(message=>message.startsWith("Inventory levels"))?"—":lowStockCount}</strong><p style={{fontSize:10,color:"#8b7c82",margin:"4px 0 10px"}}>{dashboardWarnings.some(message=>message.startsWith("Inventory levels"))?"Inventory data unavailable":lowStockCount?"Check reorder levels before service":"No low-stock alerts in loaded inventory"}</p><button type="button" className="view-all" onClick={()=>router.push("/inventory")}>Review inventory <ChevronRight size={13}/></button></article><article style={{padding:13,border:"1px solid #f0e5e7",borderRadius:12,background:"#fff"}}><span style={{fontSize:9,color:"#987d87",fontWeight:800}}>GUEST SATISFACTION</span><strong style={{display:"block",fontSize:23,color:guestRating!==null&&guestRating<3.5?"#a43b35":"#35232c",marginTop:5}}>{dashboardLoading||dashboardWarnings.some(message=>message.startsWith("Guest feedback"))?"—":guestRating===null?"—":guestRating.toFixed(1)+"/5"}</strong><p style={{fontSize:10,color:"#8b7c82",margin:"4px 0 10px"}}>{dashboardWarnings.some(message=>message.startsWith("Guest feedback"))?"Feedback data unavailable":guestFeedbackCount+" ratings recorded today"}</p><button type="button" className="view-all" onClick={()=>router.push("/analytics")}>Read guest feedback <ChevronRight size={13}/></button></article></div></section>
      <section className="panel orders-panel"><div className="panel-head"><div><h3>Today’s order activity <span className="live-pill"><i/> {dashboardRealtimeStatus==="live"?"LIVE":dashboardRealtimeStatus==="offline"?"OFFLINE":"SYNCING"}</span></h3><p>Stay on top of every guest order</p></div><button className="view-all" onClick={()=>router.push("/orders")}>View all orders <ChevronRight size={15}/></button></div>{dashboardError && <div className="dashboard-alert" role="status">{dashboardError}</div>}<div className="orders-table"><div className="order-row order-header"><span>ORDER</span><span>TABLE / TYPE</span><span>ITEMS</span><span>AMOUNT</span><span>STATUS</span><span>TIME</span><span/></div>{liveOrders.map((o)=> <div className="order-row" key={o.id}><strong className="order-id">#{o.orderNo || o.id.slice(0,8)}</strong><span className="guest-name">{o.table}<small>{o.paymentStatus || "Payment status pending"}</small></span><span className="order-items">{o.items}</span><strong className="order-amount">{currency(o.amount)}</strong><span><i className={`status-pill ${statusTone(o.status)}`}>{o.status}</i></span><span className="order-time"><Clock3 size={13}/>{timeAgo(o.createdAt)}</span><button className="row-more" aria-label={`Order ${o.orderNo}`}><MoreHorizontal size={17}/></button></div>)}{!dashboardLoading && liveOrders.length===0 && <div className="empty-orders">No orders have been recorded today yet.</div>}{dashboardLoading && <div className="empty-orders">Loading live order activity…</div>}</div></section>
      <footer className="footer"><span>© 2026 TapMenu Technologies</span><span><LifeBuoy size={13}/> Help centre <span className="footer-dot">·</span> <CircleHelp size={13}/> Documentation</span><span>Made for better hospitality <span className="footer-heart">✦</span></span></footer>
      </div>
    </section>
    <nav className="mobile-bottom-nav" aria-label="Workspace quick navigation">
      {[{label:"Home",icon:LayoutDashboard,path:"/workspace"},{label:"Orders",icon:ClipboardList,path:"/orders"},{label:"Menu",icon:UtensilsCrossed,path:"/menu"},{label:"Tables",icon:QrCode,path:"/tables"},{label:"Insights",icon:Activity,path:"/analytics"}].map(item=>{const Icon=item.icon;const selected=active===(item.label==="Home"?"Overview":item.label==="Orders"?"Live orders":item.label==="Menu"?"Menu & catalog":item.label==="Tables"?"Floor & tables" :"Analytics");return <button type="button" key={item.label} className={selected?"active":""} aria-current={selected?"page":undefined} onClick={()=>{setActive(item.label==="Home"?"Overview":item.label==="Orders"?"Live orders":item.label==="Menu"?"Menu & catalog":item.label==="Tables"?"Floor & tables" :"Analytics");router.push(item.path);}}><Icon size={19} strokeWidth={selected?2.3:1.8}/><span>{item.label}</span></button>})}
    </nav>
  <PortalMobileNav />
  </main>;
}
