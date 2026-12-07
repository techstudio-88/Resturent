"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, ChefHat, Clock3, Download, Eye, Filter, LoaderCircle, Printer, RefreshCw, Search, Utensils, Wallet, X, XCircle } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { PortalMobileNav } from "@/components/portal-navigation";

type Membership = { restaurant_id: string; name: string; role: string };
type OrderRow = { id: string; order_no: number; status: string; total_paise: number; table_code: string | null; created_at: string; payment_status: string; payment_method: string | null; notes: string | null; branch_id: string | null };
type BranchRow = { id: string; name: string };
type OrderItemRow = { order_id: string; name_snapshot: string; quantity: number; variant_name_snapshot: string | null; instructions: string | null };

const amount = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(paise / 100);
const nextStatus: Record<string, { status: string; label: string }> = {
  placed: { status: "accepted", label: "Accept order" },
  new: { status: "accepted", label: "Accept order" },
  accepted: { status: "preparing", label: "Start preparing" },
  preparing: { status: "ready", label: "Mark ready" },
  ready: { status: "served", label: "Mark served" },
  served: { status: "completed", label: "Complete order" },
};
const statusClass = (status: string) => ["ready","served","completed"].includes(status) ? "done" : ["cancelled","rejected"].includes(status) ? "cancelled" : ["placed","new","accepted"].includes(status) ? "new" : "progress";
const canAdvanceOrder = (status: string, role: string) => {
  const target = nextStatus[status]?.status;
  if (!target) return false;
  if (target === "accepted") return ["owner","manager","waiter"].includes(role);
  if (target === "preparing" || target === "ready") return ["owner","manager","kitchen"].includes(role);
  if (target === "served" || target === "completed") return ["owner","manager","waiter"].includes(role);
  return false;
};

export default function OrdersPage() {
  const router = useRouter();
  const [restaurant, setRestaurant] = useState<Membership | null>(null);
  const [timeZone, setTimeZone] = useState("Asia/Kolkata");
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [branches, setBranches] = useState<BranchRow[]>([]);
  const [branchFilter, setBranchFilter] = useState("all");
  const [items, setItems] = useState<OrderItemRow[]>([]);
  const [filter, setFilter] = useState("active");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [ageFilter, setAgeFilter] = useState<"all" | "24h" | "7d" | "overdue">("all");
  const [clockNow,setClockNow]=useState(Date.now());
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMoreOrders, setHasMoreOrders] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [paymentBusyId, setPaymentBusyId] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [realtimeStatus, setRealtimeStatus] = useState<"connecting" | "live" | "offline">("connecting");
  const notifiedOrderIds = useRef<Set<string>>(new Set());

  const loadOrders = useCallback(async (silent = false) => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { router.replace("/login"); return; }
    if (!silent) setLoading(true); setError("");
    const { data: context, error: contextError } = await supabase.rpc("get_my_tapmenu_context");
    if (contextError) { setError(contextError.message); setLoading(false); return; }
    const ctx = (context ?? {}) as { disabled?: boolean; memberships?: Membership[] };
    const current = ctx.memberships?.[0] ?? null;
    if (ctx.disabled || !current) { setError("No active restaurant workspace is linked to this account."); setLoading(false); return; }
    if ((current as {status?:string}).status === "suspended") { router.replace("/billing?workspace=suspended"); return; }
    setRestaurant(current);
    const { data: branchRows } = await supabase.from("branches").select("id,name").eq("restaurant_id", current.restaurant_id).order("name");
    setBranches((branchRows ?? []) as BranchRow[]);
    const { data: restaurantConfig } = await supabase.from("restaurants").select("timezone").eq("id", current.restaurant_id).maybeSingle();
    setTimeZone(restaurantConfig?.timezone || "Asia/Kolkata");
    const { data, error: queryError } = await supabase.from("orders")
      .select("id,order_no,status,total_paise,table_code,created_at,payment_status,payment_method,notes,branch_id")
      .eq("restaurant_id", current.restaurant_id)
      .order("created_at", { ascending: false })
      .limit(100);
    if (queryError) { setError(queryError.message); setLoading(false); return; }
    const rows = (data ?? []) as OrderRow[];
    setOrders(rows);
    setHasMoreOrders(rows.length === 100);
    const ids = rows.map(row => row.id);
    if (ids.length) {
      const { data: itemData, error: itemError } = await supabase.from("order_items")
        .select("order_id,name_snapshot,quantity,variant_name_snapshot,instructions").in("order_id", ids);
      if (itemError) setMessage("Some order item details could not be loaded.");
      setItems((itemData ?? []) as OrderItemRow[]);
    } else setItems([]);
    setLoading(false);
  }, [router]);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { router.replace("/login"); return; }
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) router.replace("/login");
      else void loadOrders();
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) router.replace("/login");
    });
    return () => subscription.unsubscribe();
  }, [loadOrders, router]);

  useEffect(()=>{const timer=window.setInterval(()=>setClockNow(Date.now()),30000);return()=>window.clearInterval(timer);},[]);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    const restaurantId = restaurant?.restaurant_id;
    if (!supabase || !restaurantId) return;
    setRealtimeStatus("connecting");
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleRefresh = (payload?: {eventType?:string;new?:Record<string,unknown>}) => {
      if(payload?.eventType==="INSERT"&&payload.new?.id){
        const orderId=String(payload.new.id);
        if(!notifiedOrderIds.current.has(orderId)){
          notifiedOrderIds.current.add(orderId);
          try{
            const prefs=JSON.parse(localStorage.getItem("tapmenu:staff-notification-preferences")||'{"browser":true,"newOrders":true}');
            if(prefs.browser&&prefs.newOrders&&"Notification" in window&&Notification.permission==="granted"){
              new Notification("New TapMenu order",{body:"A new guest order has arrived. Open Orders to review it.",tag:"tapmenu-order-"+orderId});
            }
          }catch{}
        }
      }
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => { void loadOrders(true); }, 180);
    };
    const channel = supabase.channel(`orders-live-${restaurantId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `restaurant_id=eq.${restaurantId}` }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "order_items", filter: `restaurant_id=eq.${restaurantId}` }, scheduleRefresh)
      .subscribe(status => {
        setRealtimeStatus(status === "SUBSCRIBED" ? "live" : status === "CHANNEL_ERROR" || status === "TIMED_OUT" ? "offline" : "connecting");
      });
    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      void supabase.removeChannel(channel);
    };
  }, [restaurant?.restaurant_id, loadOrders]);

  const visibleOrders = useMemo(() => {
    const matches=orders.filter(order => {
    const term = search.trim().toLowerCase();
    const createdAt = Date.parse(order.created_at);
    const cutoff = ageFilter === "24h" ? clockNow - 24 * 60 * 60 * 1000 : ageFilter === "7d" ? clockNow - 7 * 24 * 60 * 60 * 1000 : 0;
    const isActive = !["completed","cancelled","rejected"].includes(order.status);
    const matchesAge = ageFilter === "all" || (ageFilter === "overdue" ? isActive && Number.isFinite(createdAt) && createdAt <= clockNow - 20 * 60 * 1000 : Number.isFinite(createdAt) && createdAt >= cutoff);
    const matchesText = !term || ` ${order.order_no} ${order.table_code ?? ""} ${order.status} ${order.payment_status} ${order.payment_method ?? ""} ${order.notes ?? ""} `.toLowerCase().includes(term) ||
      items.some(item => item.order_id === order.id && ` ${item.name_snapshot} ${item.variant_name_snapshot ?? ""} ${item.instructions ?? ""} `.toLowerCase().includes(term));
    return (filter === "active" ? isActive : filter === "all" || order.status === filter || (filter === "placed" && order.status === "new")) &&
      (paymentFilter === "all" || (paymentFilter === "paid" ? order.payment_status === "paid" : order.payment_status !== "paid")) &&
      (branchFilter === "all" || (branchFilter === "unassigned" ? !order.branch_id : order.branch_id === branchFilter)) && matchesAge && matchesText;
    });
    return ageFilter==="overdue"?matches.sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at)):matches;
  }, [orders, items, filter, paymentFilter, ageFilter, search, branchFilter, clockNow]);


  async function loadMoreOrders() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !restaurant || loadingMore || !hasMoreOrders) return;
    setLoadingMore(true);
    setError("");
    const offset = orders.length;
    const { data, error: queryError } = await supabase.from("orders")
      .select("id,order_no,status,total_paise,table_code,created_at,payment_status,payment_method,notes,branch_id")
      .eq("restaurant_id", restaurant.restaurant_id)
      .order("created_at", { ascending: false })
      .range(offset, offset + 99);
    if (queryError) {
      setError(queryError.message);
      setLoadingMore(false);
      return;
    }
    const rows = (data ?? []) as OrderRow[];
    const newRows = rows.filter(row => !orders.some(existing => existing.id === row.id));
    if (newRows.length) {
      const ids = newRows.map(row => row.id);
      const { data: itemData, error: itemError } = await supabase.from("order_items")
        .select("order_id,name_snapshot,quantity,variant_name_snapshot,instructions")
        .in("order_id", ids);
      if (itemError) setMessage("Some older order item details could not be loaded.");
      setItems(current => [...current, ...((itemData ?? []) as OrderItemRow[])]);
      setOrders(current => [...current, ...newRows].sort((a, b) => b.created_at.localeCompare(a.created_at)));
    }
    setHasMoreOrders(rows.length === 100);
    setLoadingMore(false);
  }

  async function changeStatus(order: OrderRow, requestedStatus?: string) {
    const transition = nextStatus[order.status];
    const targetStatus = requestedStatus ?? transition?.status;
    const allowedStages = ["accepted","preparing","ready","served","completed"];
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !targetStatus || !allowedStages.includes(targetStatus) || targetStatus === order.status) return;
    setBusyId(order.id); setMessage(""); setError("");
    const { data, error: actionError } = await supabase.rpc("staff_change_order_status", {
      p_order_id: order.id,
      p_to_status: targetStatus,
      p_note: requestedStatus ? "Stage selected directly from TapMenu order workspace" : "Advanced from TapMenu order workspace",
    });
    setBusyId("");
    if (actionError) { setError(actionError.message); return; }
    const result = data as { ok?: boolean; status?: string } | null;
    if (!result?.ok) { setError("The order stage could not be updated."); return; }
    setMessage(`Order #${order.order_no} moved directly to ${targetStatus.replaceAll("_"," ")}.`);
    await loadOrders(true);
  }

  async function cancelOrder(order: OrderRow) {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !["owner", "manager"].includes(restaurant?.role ?? "") || ["completed", "cancelled"].includes(order.status)) return;
    if (!window.confirm(`Cancel order #${order.order_no}? If recipe stock was already consumed, it will be restored automatically.`)) return;
    setBusyId(order.id); setMessage(""); setError("");
    const { data, error: actionError } = await supabase.rpc("staff_change_order_status", {
      p_order_id: order.id,
      p_to_status: "cancelled",
      p_note: "Cancelled by restaurant management",
    });
    setBusyId("");
    if (actionError) { setError(actionError.message); return; }
    if (!(data as { ok?: boolean } | null)?.ok) { setError("The order could not be cancelled."); return; }
    setMessage(`Order #${order.order_no} cancelled. Any consumed recipe stock has been restored.`);
    await loadOrders();
  }

  async function markPaid(order: OrderRow) {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !["owner", "manager", "cashier"].includes(restaurant?.role ?? "") || order.payment_status === "paid") return;
    if (!window.confirm(`Confirm payment received for order #${order.order_no}? Only confirm after checking the cash/UPI receipt.`)) return;
    setPaymentBusyId(order.id); setMessage(""); setError("");
    const { data, error: paymentError } = await supabase.rpc("staff_mark_order_paid", { p_order_id: order.id });
    setPaymentBusyId("");
    if (paymentError) { setError(paymentError.message); return; }
    if (!(data as { ok?: boolean } | null)?.ok) { setError("Payment status could not be updated."); return; }
    setMessage(`Payment for order #${order.order_no} marked as paid.`);
    await loadOrders();
  }

  function printOrder(order: OrderRow, kind: "kot" | "bill" = "bill") {
    const lines = items.filter(item => item.order_id === order.id);
    const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[char] ?? char);
    const itemRows = lines.map(item =>
      `<tr><td>${escapeHtml(item.name_snapshot)}${item.variant_name_snapshot ? `<small>${escapeHtml(item.variant_name_snapshot)}</small>` : ""}${item.instructions ? `<small>Note: ${escapeHtml(item.instructions)}</small>` : ""}</td><td>${item.quantity}</td></tr>`
    ).join("");
    const popup = window.open("", "_blank", "width=420,height=720");
    if (!popup) { setError("Allow pop-ups to print an order ticket."); return; }
    const isKot = kind === "kot";
    popup.document.write(`<!doctype html><html><head><title>TapMenu ${isKot ? "KOT" : "Bill"} #${order.order_no}</title>
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <style>
        *{box-sizing:border-box}@page{size:80mm auto;margin:4mm}body{font:14px/1.45 Arial,sans-serif;color:#171717;padding:0;width:72mm;max-width:72mm;margin:auto}
        h1{font-size:20px;margin:0 0 4px}.muted{color:#555;font-size:12px}
        .rule{border-top:1px dashed #777;margin:14px 0}
        table{width:100%;border-collapse:collapse}td{padding:7px 0;border-bottom:1px dotted #bbb}
        td:last-child{text-align:right;font-weight:700}.total{display:flex;justify-content:space-between;font-size:18px;font-weight:700;margin-top:12px}
        .note{white-space:pre-wrap;margin-top:12px}.center{text-align:center}
        @media print{body{padding:0;width:100%;max-width:72mm;margin:0}}
      </style></head><body>
      <div class="center"><h1>TapMenu</h1><div class="muted">${isKot ? "KITCHEN ORDER TICKET" : "CUSTOMER BILL"}</div></div>
      <div class="rule"></div><h1>Order #${order.order_no}</h1>
      <div>${escapeHtml(order.table_code ? `Table ${order.table_code}` : "Takeaway")}</div>
      <div class="muted">${escapeHtml(new Date(order.created_at).toLocaleString("en-IN", { timeZone }))}</div>
      ${isKot ? "" : `<div class="muted">Payment: ${escapeHtml(order.payment_status || "pending")} · Method: ${escapeHtml(order.payment_method || "not recorded")}</div>`}
      <div class="rule"></div><table><tbody>${itemRows || "<tr><td>Item details unavailable</td><td>—</td></tr>"}</tbody></table>
      ${isKot ? "" : `<div class="total"><span>Total</span><span>${escapeHtml(amount(order.total_paise))}</span></div>`}
      ${order.notes ? `<div class="note"><b>Order note:</b> ${escapeHtml(order.notes)}</div>` : ""}
      <div class="rule"></div><div class="center muted">${isKot ? "Kitchen copy · TapMenu" : "Thank you · TapMenu"}</div>
      <script>window.onload=()=>{window.print();};</script></body></html>`);
    popup.document.close();
  }

  function exportOrders() {
    const rows = visibleOrders.map(order => {
      const orderItems = items.filter(item => item.order_id === order.id)
        .map(item => `${item.quantity} x ${item.name_snapshot}${item.variant_name_snapshot ? ` (${item.variant_name_snapshot})` : ""}${item.instructions ? ` [Note: ${item.instructions}]` : ""}`).join("; ");
      return [order.order_no, order.table_code ?? "Takeaway", order.branch_id ? (branches.find(branch => branch.id === order.branch_id)?.name ?? "Other branch") : "Unassigned", order.status, order.payment_status || "pending",
        order.payment_method || "not recorded", (order.total_paise / 100).toFixed(2),
        new Date(order.created_at).toISOString(), orderItems, order.notes ?? ""];
    });
    const safe = (value: string | number) => {
      const raw = String(value).replace(/[\r\n]+/g, " ");
      const protectedValue = /^[=+@\-]/.test(raw) ? `'${raw}` : raw;
      return `"${protectedValue.replace(/"/g, '""')}"`;
    };
    const csv = [["Order #","Table","Branch","Order status","Payment status","Payment method","Total INR","Created at","Items","Notes"], ...rows]
      .map(row => row.map(safe).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `tapmenu-orders-${new Date().toISOString().slice(0,10)}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const groupedOrders = useMemo(() => {
    const groups = new Map<string, { key: string; label: string; orders: OrderRow[] }>();
    for (const order of visibleOrders) {
      const key = order.table_code ? `table:${order.branch_id ?? "none"}:${order.table_code}` : `takeaway:${order.branch_id ?? "none"}`;
      const group = groups.get(key) ?? { key, label: order.table_code ? `Table ${order.table_code}${order.branch_id ? ` · ${branches.find(branch => branch.id === order.branch_id)?.name ?? "Branch"}` : ""}` : "Takeaway", orders: [] };
      group.orders.push(order); groups.set(key, group);
    }
    return [...groups.values()].sort((a,b) => Date.parse(b.orders[0]?.created_at ?? "") - Date.parse(a.orders[0]?.created_at ?? ""));
  }, [visibleOrders, branches]);
  const branchOrders = orders.filter(order =>
    branchFilter === "all" ||
    (branchFilter === "unassigned" ? !order.branch_id : order.branch_id === branchFilter)
  );
  const counts = {
    all: branchOrders.length,
    active: branchOrders.filter(order => !["completed","cancelled","rejected"].includes(order.status)).length,
    preparing: branchOrders.filter(order => order.status === "preparing").length,
    ready: branchOrders.filter(order => order.status === "ready").length,
  };
  const pendingPaymentOrders=branchOrders.filter(order=>order.payment_status!=="paid"&&!["cancelled","rejected"].includes(order.status));
  const pendingPaymentValue=pendingPaymentOrders.reduce((sum,order)=>sum+order.total_paise,0);
  const pendingPaymentByMethod=Object.entries(pendingPaymentOrders.reduce((map,order)=>{const method=(order.payment_method||"Not recorded").replaceAll("_"," ");map[method]=(map[method]||0)+order.total_paise;return map;},{} as Record<string,number>)).sort((a,b)=>b[1]-a[1]);
  function exportPendingPayments(){const safe=(value:string|number)=>{const raw=String(value).replace(/[\r\n]+/g," ");const protectedValue=/^[=+@\-]/.test(raw)?"'"+raw:raw;return '"'+protectedValue.replace(/"/g,'""')+'"';};const rows=[["Order #","Branch","Table","Order status","Payment method","Outstanding INR","Created at"],...pendingPaymentOrders.map(order=>[order.order_no,order.branch_id?(branches.find(branch=>branch.id===order.branch_id)?.name||"Other branch"):"Unassigned",order.table_code||"Takeaway",order.status,order.payment_method||"Not recorded",(order.total_paise/100).toFixed(2),new Date(order.created_at).toISOString()])];const csv=rows.map(row=>row.map(safe).join(",")).join("\r\n");const url=URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}));const link=document.createElement("a");link.href=url;link.download="tapmenu-pending-payments-"+new Date().toISOString().slice(0,10)+".csv";link.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);}
  const overdueCount=branchOrders.filter(order=>!["completed","cancelled","rejected"].includes(order.status)&&Date.parse(order.created_at)<=clockNow-20*60*1000).length;
  const selectedOrder = orders.find(order => order.id === selectedOrderId) ?? null;
  const selectedOrderItems = selectedOrder ? items.filter(item => item.order_id === selectedOrder.id) : [];
  useEffect(() => {
    if (!selectedOrderId) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setSelectedOrderId(""); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedOrderId]);
  const selectedBranchName = branchFilter === "all"
    ? "All branches"
    : branchFilter === "unassigned"
      ? "Unassigned orders"
      : branches.find(branch => branch.id === branchFilter)?.name ?? "Selected branch";

  return <main className="orders-page">
    <header className="orders-topbar"><button onClick={() => router.push("/")}><ArrowLeft size={17}/> Workspace</button><div className="orders-brand"><span><Utensils size={16}/></span> tapmenu<span>.</span></div><div className="orders-restaurant">{restaurant?.name ?? "Restaurant workspace"}</div></header>
    <div className="orders-content">
      <div className="orders-heading"><div><div className="orders-eyebrow">WORKSPACE / ORDER MANAGEMENT</div><h1>Every order, <em>under control.</em></h1><p>Review incoming orders and move each one through service.</p></div><div className="orders-heading-actions"><button className="orders-export" onClick={exportOrders} disabled={!visibleOrders.length}><Download size={15}/> Export CSV</button><button className="orders-export" onClick={exportPendingPayments} disabled={!pendingPaymentOrders.length}><Wallet size={15}/> Pending payments CSV</button><button className="orders-refresh" onClick={() => void loadOrders()} disabled={loading}><RefreshCw size={15}/> Refresh</button></div></div>
      <div className="orders-summary">
        <div><span>{branchFilter === "all" ? "ALL ORDERS" : "BRANCH ORDERS"}</span><strong>{loading ? "—" : counts.all}</strong></div>
        <div><span>ACTIVE</span><strong>{loading ? "—" : counts.active}</strong></div>
        <div><span>PREPARING</span><strong>{loading ? "—" : counts.preparing}</strong></div>
        <div><span>READY</span><strong>{loading ? "—" : counts.ready}</strong></div>
         <div><span>PENDING PAYMENT</span><strong>{loading ? "—" : pendingPaymentOrders.length}</strong><small>{amount(pendingPaymentValue)} outstanding</small></div>
         <div><span>WAITING 20M+</span><strong>{loading ? "—" : overdueCount}</strong><small>Active orders needing attention</small></div>
      </div>
      {pendingPaymentByMethod.length>0&&<div className="orders-payment-breakdown"><strong>Outstanding by method</strong>{pendingPaymentByMethod.map(([method,value])=><span key={method}>{method} <b>{amount(value)}</b></span>)}</div>}
      <section className="orders-board">
        <div className="orders-board-head"><div><h2>Order queue</h2><p>{selectedBranchName} · {ageFilter==="overdue"?"Oldest waiting first · ":"Latest 100 orders · "}{visibleOrders.length} shown · {realtimeStatus === "live" ? "Live updates connected" : realtimeStatus === "offline" ? "Live updates unavailable · use refresh" : "Connecting live updates…"}</p></div><div className="orders-search"><Search size={15}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search order, dish, note or payment"/></div></div>
        <div className="orders-filters"><Filter size={14}/>{[["active","Running"],["all","All history"],["placed","New"],["accepted","Accepted"],["preparing","Preparing"],["ready","Ready"],["served","Served"],["completed","Completed"],["rejected","Rejected"],["cancelled","Cancelled"]].map(([value,label]) => <button key={value} className={filter===value?"active":""} onClick={() => setFilter(value)}>{label}</button>)}</div>
        <div className="orders-payment-filters"><span>PAYMENT</span>{[["all","All payments"],["unpaid","Pending / unpaid"],["paid","Paid"]].map(([value,label]) => <button key={value} className={paymentFilter===value?"active":""} onClick={() => setPaymentFilter(value)}>{label}</button>)}</div>
        <div className="orders-payment-filters"><span>BRANCH</span><button className={branchFilter==="all"?"active":""} aria-pressed={branchFilter==="all"} onClick={()=>setBranchFilter("all")}>All branches</button>{branches.map(branch=><button key={branch.id} className={branchFilter===branch.id?"active":""} aria-pressed={branchFilter===branch.id} onClick={()=>setBranchFilter(branch.id)}>{branch.name}</button>)}<button className={branchFilter==="unassigned"?"active":""} aria-pressed={branchFilter==="unassigned"} onClick={()=>setBranchFilter("unassigned")}>Unassigned</button></div>
        <div className="orders-payment-filters"><span>TIME</span>{[["all","Any time"],["24h","Last 24 hours"],["7d","Last 7 days"],["overdue","Active · 20m+"]].map(([value,label]) => <button key={value} className={ageFilter===value?"active":""} aria-pressed={ageFilter===value} onClick={() => setAgeFilter(value as "all"|"24h"|"7d"|"overdue")}>{label}</button>)}</div>
        {message && <div className="orders-message">{message}</div>}
        {error && <div className="orders-error">{error}</div>}
        {loading ? <div className="orders-empty"><LoaderCircle className="orders-spin" size={22}/> Loading orders…</div> :
          visibleOrders.length === 0 ? <div className="orders-empty"><CheckCircle2 size={25}/><strong>No matching orders</strong><span>New orders will appear here when guests place them.</span></div> :
          <div className="orders-table-groups">{groupedOrders.map(group => {
            const activeCount = group.orders.filter(order => !["completed","cancelled","rejected"].includes(order.status)).length;
            const groupTotal = group.orders.reduce((sum, order) => sum + order.total_paise, 0);
            return <details className="orders-table-group" key={group.key}>
              <summary className="orders-table-summary"><div className="orders-table-summary-main"><span className="orders-table-name">{group.label}</span><span className="orders-table-count">{group.orders.length} {group.orders.length===1?"order":"orders"}</span><span className="orders-table-active">{activeCount} active</span></div><div className="orders-table-summary-side"><strong>{amount(groupTotal)}</strong><span>View orders⌄</span></div></summary>
              <div className="orders-table-orders">{group.orders.map(order => {
                const transition = nextStatus[order.status]; const orderItems = items.filter(item => item.order_id === order.id);
                return <details className={`order-card order-disclosure order-status-card status-${order.status}`} key={order.id}>
                  <summary className="order-compact-summary"><div className="order-compact-primary"><strong>#{order.order_no}</strong><span className={`order-status ${statusClass(order.status)} status-${order.status}`}>{order.status.replaceAll("_"," ")}</span>{!["completed","cancelled","rejected"].includes(order.status)&&Date.parse(order.created_at)<=clockNow-20*60*1000&&<span className="order-aging-alert">WAITING {Math.floor((clockNow-Date.parse(order.created_at))/60000)}M+</span>}</div><div className="order-compact-secondary"><span>{orderItems.length ? orderItems.slice(0,3).map(item=>`${item.quantity}× ${item.name_snapshot}`).join(" · ") : "Item details unavailable"}</span></div><span className="order-expand-label">Open details⌄</span></summary>
                  <div className="order-expanded-content"><div className="order-card-top"><div><strong>Order #{order.order_no}</strong><span className={`order-status ${statusClass(order.status)} status-${order.status}`}>{order.status.replaceAll("_"," ")}</span></div><time><Clock3 size={13}/>{new Date(order.created_at).toLocaleString("en-IN",{timeZone,day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"})}</time></div>
                    <div className="order-card-middle"><div><div className="order-table-label">{order.table_code ? `TABLE ${order.table_code}` : "TAKEAWAY"}</div><small className="order-branch-label">{order.branch_id ? (branches.find(branch => branch.id === order.branch_id)?.name ?? "Other branch") : "Unassigned branch"}</small></div><strong>{amount(order.total_paise)}</strong></div>
                    <div className="order-card-items">{orderItems.length ? orderItems.map((item,index) => <span key={`${order.id}-${index}`}><b>{item.quantity}×</b> {item.name_snapshot}{item.variant_name_snapshot&&<small>{item.variant_name_snapshot}</small>}{item.instructions&&<small className="order-item-note">Note: {item.instructions}</small>}</span>) : "Item details unavailable"}</div>{order.notes && <div className="order-card-note">Note: {order.notes}</div>}
                    <div className="order-card-bottom"><span>Payment · {order.payment_status || "pending"}{order.payment_method ? ` · ${order.payment_method.toUpperCase()}` : ""}</span><button onClick={() => setSelectedOrderId(order.id)}><Eye size={14}/> Details</button><button onClick={() => printOrder(order, "kot")}><ChefHat size={14}/> KOT</button><button onClick={() => printOrder(order, "bill")}><Printer size={14}/> Bill</button>{["owner","manager","cashier"].includes(restaurant?.role ?? "") && order.payment_status !== "paid" && <button onClick={() => void markPaid(order)} disabled={paymentBusyId===order.id}>{paymentBusyId===order.id ? <LoaderCircle className="orders-spin" size={14}/> : <Wallet size={14}/>} {paymentBusyId===order.id ? "Saving…" : "Mark paid"}</button>}{canAdvanceOrder(order.status,restaurant?.role ?? "") && <button className="order-stage-control" onClick={() => void changeStatus(order)} disabled={busyId===order.id}>{busyId===order.id?<LoaderCircle className="orders-spin" size={13}/>:null}{busyId===order.id?"Updating…":transition?.label}</button>}{["owner","manager"].includes(restaurant?.role ?? "") && !["completed","cancelled"].includes(order.status) && <button className="order-cancel-action" onClick={() => void cancelOrder(order)} disabled={busyId===order.id}>{busyId===order.id ? <LoaderCircle className="orders-spin" size={14}/> : <XCircle size={14}/>} Cancel</button>}{["completed","cancelled","rejected","expired"].includes(order.status) && <span className="order-closed"><XCircle size={13}/> Closed</span>}{order.status==="pending_confirmation" && <span className="order-closed">Awaiting waiter verification</span>}</div>
                  </div>
                </details>;
              })}</div>
            </details>;
          })}</div>
        }
        {hasMoreOrders && !loading && <div className="orders-load-more"><button className="saas-button secondary" onClick={() => void loadMoreOrders()} disabled={loadingMore}>{loadingMore ? "Loading older orders…" : "Load 100 older orders"}</button></div>}
      </section>
      
      {selectedOrder && <div className="orders-drawer-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setSelectedOrderId(""); }}>
        <aside className="orders-detail-drawer" role="dialog" aria-modal="true" aria-labelledby="orders-detail-title">
          <header className="orders-detail-head">
            <div><span className="orders-eyebrow">ORDER DETAILS</span><h2 id="orders-detail-title">Order #{selectedOrder.order_no}</h2><p>{selectedOrder.table_code ? `Table ${selectedOrder.table_code}` : "Takeaway"} · {new Date(selectedOrder.created_at).toLocaleString("en-IN",{timeZone,day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"})}</p></div>
            <button type="button" aria-label="Close order details" onClick={() => setSelectedOrderId("")}><X size={18}/></button>
          </header>
          <div className="orders-detail-body">
            <section className="orders-detail-status"><div><small>ORDER STATUS</small><strong>{selectedOrder.status.replaceAll("_"," ")}</strong></div><div><small>PAYMENT STATUS</small><strong>{selectedOrder.payment_status || "pending"}</strong></div></section>
            <section className="orders-detail-section"><h3>Items ordered</h3>{selectedOrderItems.length ? selectedOrderItems.map((item,index)=><div className="orders-detail-item" key={`${selectedOrder.id}-detail-${index}`}><div><strong>{item.quantity} × {item.name_snapshot}</strong>{item.variant_name_snapshot&&<small>{item.variant_name_snapshot}</small>}{item.instructions&&<small className="orders-detail-note">Kitchen note: {item.instructions}</small>}</div></div>) : <p className="orders-detail-muted">Item details are not available for this order.</p>}</section>
            {selectedOrder.notes && <section className="orders-detail-section"><h3>Order note</h3><p className="orders-detail-note">{selectedOrder.notes}</p></section>}
            <section className="orders-detail-section"><h3>Payment</h3><div className="orders-detail-total"><span>Order total</span><strong>{amount(selectedOrder.total_paise)}</strong></div><div className="orders-detail-meta"><span>Method</span><strong>{(selectedOrder.payment_method || "Not recorded").replaceAll("_"," ")}</strong></div>
              {["owner","manager","cashier"].includes(restaurant?.role ?? "") && selectedOrder.payment_status!=="paid" && <button className="orders-detail-primary" onClick={()=>void markPaid(selectedOrder)} disabled={paymentBusyId===selectedOrder.id}>{paymentBusyId===selectedOrder.id?<LoaderCircle className="orders-spin" size={15}/>:<Wallet size={15}/>} Confirm payment received</button>}
            </section>
            <section className="orders-detail-section"><h3>Print options</h3><div className="orders-detail-actions"><button onClick={()=>printOrder(selectedOrder,"kot")}><ChefHat size={15}/> Print KOT</button><button onClick={()=>printOrder(selectedOrder,"bill")}><Printer size={15}/> Print bill</button></div></section>
          </div>
        </aside>
      </div>}
      <footer className="orders-footer"><span>TapMenu · Restaurant OS</span><span>Order transitions are validated by your Supabase backend.</span></footer>
    </div>
  <PortalMobileNav />
  </main>;
}
