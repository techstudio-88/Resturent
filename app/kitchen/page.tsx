"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChefHat, Check, Clock3, Flame, LoaderCircle, Plus, Printer, RefreshCw, Search, Utensils } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { PortalMobileNav } from "@/components/portal-navigation";

type Membership = { restaurant_id: string; name: string; role: string };
type Branch = { id: string; name: string };
type Station = { id: string; name: string; active: boolean; sort: number };
type KitchenOrder = { id: string; order_no: number; status: string; created_at: string; table_code: string; notes: string; priority: boolean; branch_id: string | null };
type KitchenItem = { id: string; order_id: string; name_snapshot: string; quantity: number; instructions: string; station_id: string | null; station_name: string; variant_name_snapshot: string | null };
type KitchenStatus = { order_id: string; order_item_id: string; station_id: string; status: string; started_at: string | null; ready_at: string | null };

const elapsed = (date: string) => {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 60000));
  return minutes < 1 ? "Just now" : minutes < 60 ? `${minutes}m ago` : `${Math.floor(minutes / 60)}h ${minutes % 60}m ago`;
};

export default function KitchenDisplayPage() {
  const router = useRouter();
  const [restaurant, setRestaurant] = useState<Membership | null>(null);
  const [timeZone, setTimeZone] = useState("Asia/Kolkata");
  const [stations, setStations] = useState<Station[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchFilter, setBranchFilter] = useState("all");
  const [orders, setOrders] = useState<KitchenOrder[]>([]);
  const [items, setItems] = useState<KitchenItem[]>([]);
  const [kitchenStatuses, setKitchenStatuses] = useState<KitchenStatus[]>([]);
  const [stationFilter, setStationFilter] = useState("all");
  const [kitchenSearch, setKitchenSearch] = useState("");
  const [priorityOnly, setPriorityOnly] = useState(false);
  const [newStation, setNewStation] = useState("");
  const [showStationForm, setShowStationForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [realtimeStatus, setRealtimeStatus] = useState<"connecting" | "live" | "offline">("connecting");
  const [clockNow, setClockNow] = useState(() => Date.now());
  const canManage = ["owner", "manager"].includes(restaurant?.role ?? "");

  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const loadKitchen = useCallback(async (silent = false) => {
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
    const { data: restaurantConfig } = await supabase.from("restaurants").select("timezone").eq("id", current.restaurant_id).maybeSingle();
    setTimeZone(restaurantConfig?.timezone || "Asia/Kolkata");
    const [branchResult, stationResult, orderResult] = await Promise.all([
      supabase.from("branches").select("id,name").eq("restaurant_id", current.restaurant_id).order("name"),
      supabase.from("kitchen_stations").select("id,name,active,sort").eq("restaurant_id", current.restaurant_id).eq("active", true).order("sort"),
      supabase.from("orders").select("id,order_no,status,created_at,table_code,notes,priority,branch_id").eq("restaurant_id", current.restaurant_id).not("status","in","(completed,cancelled,rejected)").order("created_at",{ascending:true}).limit(80),
    ]);
    if (branchResult.error || stationResult.error || orderResult.error) {
      setError(branchResult.error?.message || stationResult.error?.message || orderResult.error?.message || "Unable to load kitchen queue.");
      setLoading(false); return;
    }
    setBranches((branchResult.data ?? []) as Branch[]);
    const stationRows = (stationResult.data ?? []) as Station[];
    const orderRows = (orderResult.data ?? []) as KitchenOrder[];
    setStations(stationRows); setOrders(orderRows);
    const orderIds = orderRows.map(row => row.id);
    if (orderIds.length) {
      const itemResult = await supabase.from("order_items")
        .select("id,order_id,name_snapshot,quantity,instructions,station_id,station_name,variant_name_snapshot")
        .in("order_id", orderIds);
      if (itemResult.error) setError(itemResult.error.message);
      setItems((itemResult.data ?? []) as KitchenItem[]);
      if (["owner", "manager", "kitchen"].includes(current.role)) {
        const syncResults = await Promise.all(orderIds.map(orderId =>
          supabase.rpc("staff_sync_kitchen_order_items", { p_order_id: orderId })
        ));
        const syncError = syncResults.find(result => result.error)?.error;
        if (syncError) setError(syncError.message);
      }
      const statusResult = await supabase.from("kitchen_order_items")
        .select("order_id,order_item_id,station_id,status,started_at,ready_at")
        .in("order_id", orderIds);
      if (statusResult.error) setError(statusResult.error.message);
      setKitchenStatuses((statusResult.data ?? []) as KitchenStatus[]);
    } else { setItems([]); setKitchenStatuses([]); }
    setLoading(false);
  }, [router]);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { router.replace("/login"); return; }
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) router.replace("/login");
      else void loadKitchen();
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) router.replace("/login");
    });
    return () => subscription.unsubscribe();
  }, [loadKitchen, router]);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    const restaurantId = restaurant?.restaurant_id;
    if (!supabase || !restaurantId) return;
    setRealtimeStatus("connecting");
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => { void loadKitchen(true); }, 180);
    };
    const channel = supabase.channel(`kitchen-live-${restaurantId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `restaurant_id=eq.${restaurantId}` }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "order_items", filter: `restaurant_id=eq.${restaurantId}` }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "kitchen_order_items", filter: `restaurant_id=eq.${restaurantId}` }, scheduleRefresh)
      .subscribe(status => {
        setRealtimeStatus(status === "SUBSCRIBED" ? "live" : status === "CHANNEL_ERROR" || status === "TIMED_OUT" ? "offline" : "connecting");
      });
    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      void supabase.removeChannel(channel);
    };
  }, [restaurant?.restaurant_id, loadKitchen]);

  const statusFor = (item: KitchenItem) => kitchenStatuses.find(row => row.order_item_id === item.id && (!item.station_id || row.station_id === item.station_id))?.status ?? "accepted";
  const visibleOrders = useMemo(() => orders.filter(order => {
    const orderItems = items.filter(item => item.order_id === order.id);
    const term = kitchenSearch.trim().toLowerCase();
    const matchesBranch = branchFilter === "all" || (branchFilter === "unassigned" ? !order.branch_id : order.branch_id === branchFilter);
    const matchesStation = stationFilter === "all" || orderItems.some(item => item.station_id === stationFilter || kitchenStatuses.some(row => row.order_item_id === item.id && row.station_id === stationFilter));
    const branchName = order.branch_id ? branches.find(branch => branch.id === order.branch_id)?.name ?? "" : "unassigned";
    const matchesSearch = !term || ` ${order.order_no} ${order.table_code ?? ""} ${order.notes ?? ""} ${branchName} `.toLowerCase().includes(term) ||
      orderItems.some(item => ` ${item.name_snapshot} ${item.variant_name_snapshot ?? ""} ${item.instructions ?? ""} `.toLowerCase().includes(term));
    return matchesBranch && matchesStation && matchesSearch && (!priorityOnly || order.priority);
  }), [orders, items, stationFilter, kitchenStatuses, kitchenSearch, priorityOnly, branchFilter, branches]);

  const branchScopedOrders = useMemo(() => orders.filter(order => branchFilter === "all" || (branchFilter === "unassigned" ? !order.branch_id : order.branch_id === branchFilter)), [orders, branchFilter]);
  const branchScopedIds = useMemo(() => new Set(branchScopedOrders.map(order => order.id)), [branchScopedOrders]);
  const branchScopedItems = useMemo(() => items.filter(item => branchScopedIds.has(item.order_id)), [items, branchScopedIds]);

  function printKitchenTicket(order: KitchenOrder, stationId?: string) {
    const orderItems = items.filter(item => item.order_id === order.id &&
      (stationId ? item.station_id === stationId : true));
    const stationName = stationId ? stations.find(station => station.id === stationId)?.name ?? "Kitchen" : "All stations";
    const branchName = order.branch_id ? branches.find(branch => branch.id === order.branch_id)?.name ?? "Other branch" : "Unassigned branch";
    const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[char] ?? char);
    const rows = orderItems.map(item => `<li><div class="item"><b>${item.quantity}×</b><span>${escapeHtml(item.name_snapshot)}${item.variant_name_snapshot ? `<small>${escapeHtml(item.variant_name_snapshot)}</small>` : ""}${item.instructions ? `<small class="note">Note: ${escapeHtml(item.instructions)}</small>` : ""}</span></div></li>`).join("");
    const popup = window.open("", "_blank", "width=420,height=720");
    if (!popup) { setError("Allow pop-ups to print kitchen tickets."); return; }
    popup.document.write(`<!doctype html><html><head><title>Kitchen #${order.order_no}</title>
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <style>
        *{box-sizing:border-box}@page{size:80mm auto;margin:4mm}body{font:15px/1.4 Arial,sans-serif;color:#111;padding:0;width:72mm;max-width:72mm;margin:auto}
        h1{font-size:23px;margin:0}.station{font-size:13px;font-weight:800;letter-spacing:1px;margin:7px 0 12px}
        .meta{font-size:12px;margin:4px 0}.rule{border-top:2px dashed #555;margin:13px 0}
        ul{list-style:none;padding:0;margin:0}li{padding:10px 0;border-bottom:1px dashed #aaa}
        .item{display:flex;gap:10px;font-size:17px}.item>b{min-width:32px;font-size:20px}
        .item span{font-weight:700}.item small{display:block;font-size:12px;font-weight:400;margin-top:4px}
        .item small.note{font-weight:700}.order-note{font-size:14px;font-weight:700;white-space:pre-wrap;margin-top:12px}
        @media print{body{padding:0;width:100%;max-width:72mm;margin:0}}
      </style></head><body>
      <h1>ORDER #${order.order_no}</h1><div class="station">${escapeHtml(stationName.toUpperCase())}</div>
      <div class="meta">${escapeHtml(branchName)}</div><div class="meta">${escapeHtml(order.table_code ? `TABLE ${order.table_code}` : "TAKEAWAY")}</div>
      <div class="meta">${escapeHtml(new Date(order.created_at).toLocaleString("en-IN", { timeZone }))}</div>
      <div class="rule"></div><ul>${rows || "<li>Items unavailable for this station</li>"}</ul>
      ${order.notes ? `<div class="order-note">ORDER NOTE: ${escapeHtml(order.notes)}</div>` : ""}
      <div class="rule"></div><div class="meta">TapMenu Kitchen</div>
      <script>window.onload=()=>{window.print();};</script></body></html>`);
    popup.document.close();
  }

  async function addStation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !restaurant || !canManage || !newStation.trim()) return;
    setBusy("station"); setNotice(""); setError("");
    const { error: insertError } = await supabase.from("kitchen_stations").insert({ restaurant_id: restaurant.restaurant_id, name: newStation.trim(), sort: stations.length, active: true });
    setBusy("");
    if (insertError) { setError(insertError.message); return; }
    setNewStation(""); setShowStationForm(false); setNotice("Kitchen station created."); await loadKitchen();
  }

  async function advanceOrder(order: KitchenOrder, stationId: string) {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setBusy(order.id); setError(""); setNotice("");
    const { data, error: actionError } = await supabase.rpc("staff_change_kitchen_status", {
      p_order_id: order.id, p_station_id: stationId, p_to_status: "preparing",
    });
    setBusy("");
    if (actionError) { setError(actionError.message); return; }
    if (!(data as { ok?: boolean } | null)?.ok) { setError("Kitchen status was not updated."); return; }
    setNotice(`Order #${order.order_no} sent to preparation.`); await loadKitchen();
  }

  async function markReady(order: KitchenOrder, stationId: string) {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setBusy(order.id); setError(""); setNotice("");
    const { data, error: actionError } = await supabase.rpc("staff_change_kitchen_status", {
      p_order_id: order.id, p_station_id: stationId, p_to_status: "ready",
    });
    setBusy("");
    if (actionError) { setError(actionError.message); return; }
    if (!(data as { ok?: boolean } | null)?.ok) { setError("Kitchen status was not updated."); return; }
    setNotice(`Order #${order.order_no} marked ready.`); await loadKitchen();
  }

  return <main className="kds-page">
    <header className="kds-topbar"><button onClick={() => router.push("/")}><ArrowLeft size={17}/> Workspace</button><div className="kds-brand"><span><ChefHat size={17}/></span> tapmenu<span>.</span><b>KITCHEN</b></div><div className="kds-right"><span><i/> {realtimeStatus === "live" ? "LIVE QUEUE" : realtimeStatus === "offline" ? "RECONNECTING" : "CONNECTING"}</span><button onClick={() => void loadKitchen()} disabled={loading}><RefreshCw size={14}/></button></div></header>
    <div className="kds-content">
      <div className="kds-heading"><div><div className="kds-eyebrow">RESTAURANT OPERATIONS / KITCHEN</div><h1>Kitchen <em>display.</em></h1><p>{restaurant?.name ?? "Restaurant workspace"} · Starting the first station consumes configured recipe stock; insufficient stock blocks the start.</p></div>{canManage && <button className="kds-add" onClick={() => setShowStationForm(value => !value)}><Plus size={15}/> Add station</button>}</div>
      <div className="kds-stats"><div><span>OPEN TICKETS</span><strong>{loading?"—":branchScopedOrders.length}</strong></div><div><span>ITEMS IN QUEUE</span><strong>{loading?"—":branchScopedItems.length}</strong></div><div><span>IN PREPARATION</span><strong>{loading?"—":kitchenStatuses.filter(row=>row.status==="preparing"&&branchScopedIds.has(row.order_id)).length}</strong></div><div><span>READY ITEMS</span><strong>{loading?"—":kitchenStatuses.filter(row=>row.status==="ready"&&branchScopedIds.has(row.order_id)).length}</strong></div></div>
      {showStationForm && <form className="kds-station-form" onSubmit={addStation}><input value={newStation} onChange={event=>setNewStation(event.target.value)} placeholder="Station name, e.g. Hot kitchen" required maxLength={60}/><button disabled={busy==="station"}>{busy==="station"?"Saving…":"Create station"}</button></form>}
      {notice && <div className="kds-notice">{notice}</div>}{error && <div className="kds-error">{error}</div>}
      <div className="kds-toolbar"><div><Flame size={16}/><strong>Production queue</strong><span>{visibleOrders.length} tickets</span></div><div className="kds-queue-tools"><label className="kds-branch-filter">Branch<select value={branchFilter} onChange={event=>setBranchFilter(event.target.value)}><option value="all">All branches</option>{branches.map(branch=><option key={branch.id} value={branch.id}>{branch.name}</option>)}<option value="unassigned">Unassigned</option></select></label><label className="kds-search"><Search size={14}/><input value={kitchenSearch} onChange={event=>setKitchenSearch(event.target.value)} placeholder="Search ticket or dish…"/></label><button className={priorityOnly?"kds-priority-filter active":"kds-priority-filter"} aria-pressed={priorityOnly} onClick={()=>setPriorityOnly(value=>!value)}>Priority only</button><div className="kds-tabs"><button className={stationFilter==="all"?"active":""} onClick={()=>setStationFilter("all")}>All stations</button>{stations.map(station=><button key={station.id} className={stationFilter===station.id?"active":""} onClick={()=>setStationFilter(station.id)}>{station.name}</button>)}</div></div></div>
      {loading ? <div className="kds-empty"><LoaderCircle className="kds-spin" size={24}/> Loading kitchen queue…</div> :
      stations.length===0 ? <div className="kds-empty"><ChefHat size={30}/><strong>Set up your kitchen stations</strong><span>Create stations such as Hot Kitchen, Bar, Desserts or Tandoor to organise incoming tickets.</span><button onClick={()=>setShowStationForm(true)}>Create first station</button></div> :
      visibleOrders.length===0 ? <div className="kds-empty"><Check size={28}/><strong>Kitchen is clear</strong><span>New active orders will appear here automatically.</span></div> :
      <div className="kds-ticket-grid">{visibleOrders.map(order=>{
        const orderItems=items.filter(item=>item.order_id===order.id);
        const stationsForOrder=stations.filter(station=>orderItems.some(item=>item.station_id===station.id || kitchenStatuses.some(row=>row.order_item_id===item.id && row.station_id===station.id)));
        return <article className={`kds-ticket ${order.priority?"priority":""}`} key={order.id}>
          <div className="kds-ticket-head"><div><span className="kds-ticket-number">#{order.order_no}</span>{order.priority&&<i className="kds-priority">PRIORITY</i>}</div><div className="kds-ticket-head-actions"><span className={`kds-ticket-time ${clockNow-Date.parse(order.created_at)>=20*60*1000?"waiting":""}`} title="Time since order was placed"><Clock3 size={13}/>{elapsed(order.created_at)}{clockNow-Date.parse(order.created_at)>=20*60*1000&&<b>WAITING 20M+</b>}</span><button className="kds-print" onClick={()=>printKitchenTicket(order)}><Printer size={13}/> Print all</button></div></div>
          <div className="kds-ticket-table">{order.table_code ? `TABLE ${order.table_code}` : "TAKEAWAY"} <small>{order.branch_id ? branches.find(branch=>branch.id===order.branch_id)?.name ?? "Other branch" : "Unassigned branch"}</small></div>
          <div className="kds-ticket-items">{orderItems.map(item=><div className="kds-line" key={item.id}><strong>{item.quantity}×</strong><div><b>{item.name_snapshot}</b>{item.variant_name_snapshot&&<small>{item.variant_name_snapshot}</small>}{item.instructions&&<small className="kds-instructions">Note: {item.instructions}</small>}</div><span>{item.station_name || "Kitchen"}</span></div>)}</div>
          {order.notes&&<div className="kds-ticket-note">Order note: {order.notes}</div>}
          <div className="kds-ticket-actions">{stationsForOrder.length ? stationsForOrder.map(station=>{
            const state=kitchenStatuses.find(row=>row.order_id===order.id&&row.station_id===station.id)?.status ?? "accepted";
            return <div key={station.id}><span>{station.name} · {state}</span><button className="kds-print-station" onClick={()=>printKitchenTicket(order,station.id)}><Printer size={12}/> Print</button>{state!=="ready"&&state!=="completed"&&<button disabled={busy===order.id} onClick={()=>state==="preparing"?void markReady(order,station.id):void advanceOrder(order,station.id)}>{busy===order.id?<LoaderCircle size={13}/>:<Check size={13}/>} {state==="preparing"?"Mark ready":"Start preparing"}</button>}</div>;
          }) : <span className="kds-unassigned">Items are not assigned to a kitchen station yet.</span>}</div>
        </article>;
      })}</div>}
      <footer className="kds-footer"><span>TapMenu · Kitchen operations</span><span>Updates are validated by Supabase kitchen permissions.</span></footer>
    </div>
  <PortalMobileNav />
  </main>;
}
