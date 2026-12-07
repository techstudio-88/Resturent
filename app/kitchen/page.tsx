"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, AudioLines, Bell, ChefHat, Check, CheckCircle2, ClipboardList, Clock3, CookingPot, Flame, LoaderCircle, LogOut, Plus, Printer, RefreshCw, Search, Timer, Volume2 } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { PortalMobileNav } from "@/components/portal-navigation";
import "./kitchen.css";

type KitchenSupabaseClient = NonNullable<ReturnType<typeof getSupabaseBrowserClient>>;
type KitchenRpcResponse = { data: unknown; error: { message: string } | null };
const kitchenRpc = (client: KitchenSupabaseClient, name: string, args?: Record<string, unknown>) =>
  (client.rpc as unknown as (rpcName: string, rpcArgs?: Record<string, unknown>) => Promise<KitchenRpcResponse>)(name, args);


type Membership = { restaurant_id: string; name: string; role: string };
type Branch = { id: string; name: string };
type Station = { id: string; name: string; active: boolean; sort: number };
type KitchenOrder = { id: string; order_no: number; status: string; created_at: string; confirmed_at?: string | null; table_code: string; notes: string; priority: boolean; branch_id: string | null };
type KitchenItem = { id: string; order_id: string; name_snapshot: string; quantity: number; instructions: string; station_id: string | null; station_name: string; variant_name_snapshot: string | null; prep_minutes_snapshot?: number };
type KitchenStatus = { order_id: string; order_item_id: string; station_id: string; status: string; started_at: string | null; ready_at: string | null; completed_by?: string | null; completed_at?: string | null };
type KitchenStaff = { user_id: string; display_name: string; role: string; station_ids: string[] };
type KitchenHistory = { order_id: string; order_item_id: string; order_no: number; table_code: string; dish_name: string; quantity: number; status: string; completed_at: string; staff_name: string };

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
  const [activeLane, setActiveLane] = useState<"new" | "preparing" | "overdue" | "ready">("new");
  const [assignedStationIds, setAssignedStationIds] = useState<string[]>([]);
  const [stationAssignmentsConfigured, setStationAssignmentsConfigured] = useState(false);
  const [stationStaff, setStationStaff] = useState<KitchenStaff[]>([]);
  const [showPreviousOrders, setShowPreviousOrders] = useState(false);
  const [previousOrders, setPreviousOrders] = useState<KitchenHistory[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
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
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>("default");
  const [newOrderAlert, setNewOrderAlert] = useState<KitchenOrder | null>(null);
  const seenOrderIds = useRef<Set<string> | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const canManage = ["owner", "manager"].includes(restaurant?.role ?? "");
  const signOutKitchen = async () => { const supabase = getSupabaseBrowserClient(); if (supabase) await supabase.auth.signOut(); router.replace("/login"); router.refresh(); };

  const playKitchenChime = useCallback((force = false) => {
    if (!soundEnabled && !force) return;
    try {
      const AudioContextClass = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextClass) return;
      const context = audioContextRef.current ?? new AudioContextClass();
      audioContextRef.current = context;
      if (context.state === "suspended") void context.resume();
      const now = context.currentTime;
      [880, 1174, 880].forEach((frequency, index) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = "sine";
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0.0001, now + index * 0.22);
        gain.gain.exponentialRampToValueAtTime(0.16, now + index * 0.22 + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + index * 0.22 + 0.18);
        oscillator.connect(gain); gain.connect(context.destination);
        oscillator.start(now + index * 0.22); oscillator.stop(now + index * 0.22 + 0.2);
      });
    } catch { /* Audio is optional when the device blocks playback. */ }
  }, [soundEnabled]);

  const announceKitchenOrder = useCallback((order: KitchenOrder, orderItems: KitchenItem[], force = false) => {
    if ((!voiceEnabled && !force) || !("speechSynthesis" in window)) return;
    const stationItems = orderItems.filter(item => {
      const resolvedStation = item.station_id ?? kitchenStatuses.find(row => row.order_item_id === item.id)?.station_id;
      return stationFilter === "all" || resolvedStation === stationFilter;
    });
    if (!stationItems.length) return;
    const stationName = stationFilter === "all" ? "किचन" : stations.find(station => station.id === stationFilter)?.name ?? "किचन";
    const dishLines = stationItems.map(item => {
      const details = [item.variant_name_snapshot, item.instructions].filter(Boolean).join("। ");
      return `${item.station_name || stationName} स्टेशन पर ${item.quantity} ${item.name_snapshot}${details ? `। कस्टमाइजेशन: ${details}` : ""}`;
    }).join("। ");
    const orderText = `नया ऑर्डर। ${stationName} स्टेशन के लिए। ऑर्डर नंबर ${order.order_no}। ${order.table_code ? `टेबल नंबर ${order.table_code}` : "टेक अवे ऑर्डर"}। ${dishLines}। ${order.notes ? `ऑर्डर नोट: ${order.notes}।` : ""}`;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(`${orderText} अब यही ऑर्डर एक बार फिर सुनिए। ${orderText}`);
    utterance.lang = "hi-IN";
    utterance.rate = 0.92;
    utterance.pitch = 1;
    const voices = window.speechSynthesis.getVoices();
    const hindiVoice = voices.find(voice => voice.lang.toLowerCase() === "hi-in") || voices.find(voice => voice.lang.toLowerCase().startsWith("hi"));
    if (hindiVoice) utterance.voice = hindiVoice;
    window.speechSynthesis.speak(utterance);
  }, [voiceEnabled, stationFilter, stations, kitchenStatuses]);

  useEffect(() => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    setNotificationPermission(Notification.permission);
  }, []);

  useEffect(() => {
    if (loading || !restaurant) return;
    if (!seenOrderIds.current) {
      seenOrderIds.current = new Set(orders.filter(order => ["accepted","preparing","ready"].includes(order.status)).map(order => order.id));
      return;
    }
    const freshOrders = orders.filter(order => ["accepted","preparing","ready"].includes(order.status) && !seenOrderIds.current?.has(order.id));
    freshOrders.forEach(order => {
      const orderItems = items.filter(item => item.order_id === order.id);
      if (!orderItems.length) return;
      seenOrderIds.current?.add(order.id);
      setNewOrderAlert(order);
      playKitchenChime();
      if ("Notification" in window && Notification.permission === "granted") {
        try {
          const notification = new Notification(`नया ऑर्डर #${order.order_no}`, {
            body: orderItems.map(item => `${item.quantity}× ${item.name_snapshot}${item.variant_name_snapshot ? ` · ${item.variant_name_snapshot}` : ""}${item.instructions ? ` · ${item.instructions}` : ""}`).join("\n") + (order.notes ? `\nऑर्डर नोट: ${order.notes}` : ""),
            tag: `tapmenu-order-${order.id}`,
          });
          notification.onclick = () => { window.focus(); notification.close(); };
        } catch { /* In-app alert remains available if system notifications are blocked. */ }
      }
      announceKitchenOrder(order, orderItems);
      window.setTimeout(() => setNewOrderAlert(current => current?.id === order.id ? null : current), 9000);
    });
  }, [orders, items, loading, restaurant, playKitchenChime, announceKitchenOrder]);

  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const loadKitchen = useCallback(async (silent = false) => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { router.replace("/login"); return; }
    if (!silent) { setLoading(true); setError(""); }
    const { data: context, error: contextError } = await supabase.rpc("get_my_tapmenu_context");
    if (contextError) { setError(contextError.message); setLoading(false); return; }
    const ctx = (context ?? {}) as { disabled?: boolean; memberships?: Membership[] };
    const current = ctx.memberships?.[0] ?? null;
    if (ctx.disabled || !current) { setError("No active restaurant workspace is linked to this account."); setLoading(false); return; }
    if (!["kitchen", "owner", "manager"].includes(current.role)) { router.replace(current.role === "waiter" ? "/service-requests" : "/orders"); return; }
    if ((current as {status?:string}).status === "suspended") { router.replace("/billing?workspace=suspended"); return; }
    setRestaurant(current);
    const { data: restaurantConfig } = await supabase.from("restaurants").select("timezone").eq("id", current.restaurant_id).maybeSingle();
    setTimeZone(restaurantConfig?.timezone || "Asia/Kolkata");
    const [branchResult, stationResult, orderResult] = await Promise.all([
      supabase.from("branches").select("id,name").eq("restaurant_id", current.restaurant_id).order("name"),
      supabase.from("kitchen_stations").select("id,name,active,sort").eq("restaurant_id", current.restaurant_id).eq("active", true).order("sort"),
      supabase.from("orders").select("id,order_no,status,created_at,confirmed_at,table_code,notes,priority,branch_id").eq("restaurant_id", current.restaurant_id).not("status","in","(completed,cancelled,rejected,expired)").order("created_at",{ascending:true}).limit(80),
    ]);
    if (branchResult.error || stationResult.error || orderResult.error) {
      setError(branchResult.error?.message || stationResult.error?.message || orderResult.error?.message || "Unable to load kitchen queue.");
      setLoading(false); return;
    }
    setBranches((branchResult.data ?? []) as Branch[]);
    const stationRows = (stationResult.data ?? []) as Station[];
    const orderRows = (orderResult.data ?? []) as KitchenOrder[];
    setStations(stationRows); setOrders(orderRows);
    if (current.role === "kitchen") {
      const { data: stationContext, error: assignmentError } = await kitchenRpc(supabase, "staff_get_my_kitchen_station_context");
      if (assignmentError) setError(assignmentError.message);
      const contextValue = (stationContext ?? {}) as { has_assignments?: boolean; station_ids?: string[] };
      const assigned = contextValue.station_ids ?? [];
      setAssignedStationIds(assigned);
      setStationAssignmentsConfigured(Boolean(contextValue.has_assignments));
      setStationFilter(selected => assigned.includes(selected) ? selected : assigned[0] ?? (contextValue.has_assignments ? "none" : "all"));
    } else {
      setStationAssignmentsConfigured(false);
      setAssignedStationIds(stationRows.map(station => station.id));
      if (["owner", "manager"].includes(current.role)) {
        const { data: staffRows, error: staffError } = await kitchenRpc(supabase, "staff_list_kitchen_station_assignments");
        if (staffError) setError(staffError.message);
        setStationStaff((Array.isArray(staffRows) ? staffRows : []) as KitchenStaff[]);
      }
    }
    const orderIds = orderRows.map(row => row.id);
    if (orderIds.length) {
      const itemResult = await supabase.from("order_items")
        .select("id,order_id,name_snapshot,quantity,instructions,station_id,station_name,variant_name_snapshot,prep_minutes_snapshot")
        .in("order_id", orderIds);
      if (itemResult.error) setError(itemResult.error.message);
      setItems((itemResult.data ?? []) as KitchenItem[]);
      // Reconcile legacy kitchen rows only on initial load. Running this on each
      // realtime refresh can emit more changes and cause a refresh loop.
      if (!silent && ["owner", "manager", "kitchen"].includes(current.role)) {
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

  const visibleOrders = useMemo(() => orders.filter(order => {
    const orderItems = items.filter(item => item.order_id === order.id);
    const stationItems = orderItems.filter(item => {
      const resolvedStation = item.station_id ?? kitchenStatuses.find(row => row.order_item_id === item.id)?.station_id;
      return stationFilter === "all" || resolvedStation === stationFilter;
    });
    const term = kitchenSearch.trim().toLowerCase();
    const matchesBranch = branchFilter === "all" || (branchFilter === "unassigned" ? !order.branch_id : order.branch_id === branchFilter);
    const matchesStation = stationItems.length > 0;
    const branchName = order.branch_id ? branches.find(branch => branch.id === order.branch_id)?.name ?? "" : "unassigned";
    const matchesSearch = !term || ` ${order.order_no} ${order.table_code ?? ""} ${order.notes ?? ""} ${branchName} `.toLowerCase().includes(term) ||
      stationItems.some(item => ` ${item.name_snapshot} ${item.variant_name_snapshot ?? ""} ${item.instructions ?? ""} `.toLowerCase().includes(term));
    return matchesBranch && matchesStation && matchesSearch && (!priorityOnly || order.priority);
  }), [orders, items, stationFilter, kitchenStatuses, kitchenSearch, priorityOnly, branchFilter, branches]);

  const itemStatus = (itemId: string) => kitchenStatuses.find(row => row.order_item_id === itemId)?.status ?? "accepted";
  const laneItems = (orderId: string, lane: "new" | "preparing" | "overdue" | "ready") => items.filter(item => {
    if (item.order_id !== orderId) return false;
    const resolvedStation = item.station_id ?? kitchenStatuses.find(row => row.order_item_id === item.id)?.station_id;
    if (stationFilter !== "all" && resolvedStation !== stationFilter) return false;
    const status = itemStatus(item.id);
    const order=orders.find(row=>row.id===orderId);
    const age=order?Math.max(0,Math.floor((Date.now()-new Date(order.confirmed_at??order.created_at).getTime())/60000)):0;
    const target=Math.max(1,item.prep_minutes_snapshot??15);
    return lane==="new"?status==="accepted":lane==="preparing"?status==="preparing"&&age<=target:lane==="overdue"?status==="preparing"&&age>target:status==="ready";
  });
  const laneOrders = visibleOrders.filter(order => laneItems(order.id, activeLane).length > 0);
  const laneCount = (lane: "new" | "preparing" | "overdue" | "ready") => visibleOrders.reduce((total, order) => total + laneItems(order.id, lane).length, 0);
  const branchScopedOrders = useMemo(() => orders.filter(order => branchFilter === "all" || (branchFilter === "unassigned" ? !order.branch_id : order.branch_id === branchFilter)), [orders, branchFilter]);
  const branchScopedIds = useMemo(() => new Set(branchScopedOrders.map(order => order.id)), [branchScopedOrders]);
  const branchScopedItems = useMemo(() => items.filter(item => branchScopedIds.has(item.order_id)), [items, branchScopedIds]);

  function printKitchenTicket(order: KitchenOrder, stationId?: string) {
    const orderItems = items.filter(item => item.order_id === order.id &&
      (stationId ? (item.station_id ?? kitchenStatuses.find(row => row.order_item_id === item.id)?.station_id) === stationId : true));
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

  async function changeItemStatus(item: KitchenItem, nextStatus: "preparing" | "ready") {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setBusy(item.id); setError(""); setNotice("");
    const { data, error: actionError } = await kitchenRpc(supabase, "staff_change_kitchen_item_status", {
      p_order_item_id: item.id, p_to_status: nextStatus,
    });
    setBusy("");
    if (actionError) { setError(actionError.message); return; }
    if (!(data as { ok?: boolean } | null)?.ok) { setError("Dish status was not updated."); return; }
    setNotice(nextStatus === "preparing" ? `${item.name_snapshot} is now being prepared.` : `${item.name_snapshot} is ready for service.`);
    await loadKitchen();
  }

  async function toggleStationAssignment(userId: string, stationId: string, assigned: boolean) {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setBusy(`${userId}-${stationId}`); setError(""); setNotice("");
    const { error: assignmentError } = await kitchenRpc(supabase, "staff_assign_kitchen_station", {
      p_user_id: userId, p_station_id: stationId, p_assigned: !assigned,
    });
    setBusy("");
    if (assignmentError) { setError(assignmentError.message); return; }
    const { data, error: refreshError } = await kitchenRpc(supabase, "staff_list_kitchen_station_assignments");
    if (refreshError) { setError(refreshError.message); return; }
    setStationStaff((Array.isArray(data) ? data : []) as KitchenStaff[]);
    setNotice("Kitchen station assignment updated.");
  }

  async function loadPreviousOrders() {
    const supabase = getSupabaseBrowserClient();
    const targetStation = stationFilter === "all" ? stations[0]?.id : stationFilter;
    if (!supabase || !targetStation) return;
    setHistoryLoading(true);
    const { data, error: historyError } = await kitchenRpc(supabase, "staff_get_kitchen_history", {
      p_station_id: targetStation, p_limit: 60,
    });
    setHistoryLoading(false);
    if (historyError) { setError(historyError.message); return; }
    setPreviousOrders((Array.isArray(data) ? data : []) as KitchenHistory[]);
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
    <PortalMobileNav />
    <header className="kds-topbar"><button onClick={() => router.push(restaurant?.role === "kitchen" ? "/login" : "/workspace")}><ArrowLeft size={17}/> Exit kitchen</button><div className="kds-brand"><span><ChefHat size={17}/></span> tapmenu<span>.</span><b>KITCHEN</b></div><div className="kds-right"><span><i/> {realtimeStatus === "live" ? "LIVE QUEUE" : realtimeStatus === "offline" ? "RECONNECTING" : "CONNECTING"}</span><button type="button" className="kds-logout" onClick={()=>void signOutKitchen()}><LogOut size={14}/> Log out</button><button type="button" aria-label="Refresh kitchen queue" onClick={() => void loadKitchen()} disabled={loading}><RefreshCw size={14}/></button></div></header>
    <div className="kds-content">
      <section className="kds-alert-settings" aria-label="Kitchen alerts">
        <div className="kds-alert-copy"><strong>Order alerts</strong><span>Sound, Hindi voice announcement and device notifications</span></div>
        <div className="kds-alert-actions">
          <button type="button" className={soundEnabled ? "enabled" : ""} onClick={() => { const enabling = !soundEnabled; setSoundEnabled(enabling); if (enabling) playKitchenChime(true); }}><Volume2 size={15}/>{soundEnabled ? "Sound on" : "Enable sound"}</button>
          <button type="button" className={voiceEnabled ? "enabled" : ""} onClick={() => { setVoiceEnabled(value => !value); if (!voiceEnabled && "speechSynthesis" in window) { const test = new SpeechSynthesisUtterance("हिंदी ऑर्डर अनाउंसमेंट चालू है"); test.lang = "hi-IN"; window.speechSynthesis.speak(test); } }}><AudioLines size={15}/>{voiceEnabled ? "Hindi voice on" : "Enable Hindi voice"}</button>
          <button type="button" className={notificationPermission === "granted" ? "enabled" : ""} onClick={async () => { if (!("Notification" in window)) { setError("This browser does not support device notifications."); return; } const permission = await Notification.requestPermission(); setNotificationPermission(permission); if (permission !== "granted") setNotice("Device notifications are blocked. You can still use in-app alerts and sound."); else setNotice("Device notifications enabled."); }}><Bell size={15}/>{notificationPermission === "granted" ? "Notifications on" : "Allow notifications"}</button>
        </div>
      </section>
      {newOrderAlert && <div className="kds-new-order-toast" role="status"><span className="kds-toast-pulse"><Bell size={18}/></span><div><strong>नया ऑर्डर आया है · #{newOrderAlert.order_no}</strong><small>{newOrderAlert.table_code ? `टेबल ${newOrderAlert.table_code}` : "Takeaway"} · ऑर्डर स्टेशन पर भेज दिया गया</small></div><button type="button" onClick={() => setNewOrderAlert(null)} aria-label="Dismiss notification">×</button></div>}
      <div className="kds-heading"><div><div className="kds-eyebrow">DEDICATED KITCHEN WORKSPACE</div><h1>Kitchen <em>control.</em></h1><p>{restaurant?.name ?? "Restaurant workspace"} · Select your station, then move each dish through its service stage.</p></div>{canManage && <button className="kds-add" onClick={() => setShowStationForm(value => !value)}><Plus size={15}/> Add station</button>}</div>
      <div className="kds-stats"><div><span>OPEN TICKETS</span><strong>{loading?"—":branchScopedOrders.length}</strong></div><div><span>ITEMS IN QUEUE</span><strong>{loading?"—":branchScopedItems.length}</strong></div><div><span>IN PREPARATION</span><strong>{loading?"—":kitchenStatuses.filter(row=>row.status==="preparing"&&branchScopedIds.has(row.order_id)).length}</strong></div><div><span>READY ITEMS</span><strong>{loading?"—":kitchenStatuses.filter(row=>row.status==="ready"&&branchScopedIds.has(row.order_id)).length}</strong></div></div>
      {showStationForm && <form className="kds-station-form" onSubmit={addStation}><input value={newStation} onChange={event=>setNewStation(event.target.value)} placeholder="Station name, e.g. Hot kitchen" required maxLength={60}/><button disabled={busy==="station"}>{busy==="station"?"Saving…":"Create station"}</button></form>}
      {notice && <div className="kds-notice">{notice}</div>}{error && <div className="kds-error">{error}</div>}
      <div className="kds-toolbar"><div><Flame size={16}/><strong>Station production</strong><span>{visibleOrders.length} active tickets</span></div><div className="kds-queue-tools"><label className="kds-branch-filter">Branch<select value={branchFilter} onChange={event=>setBranchFilter(event.target.value)}><option value="all">All branches</option>{branches.map(branch=><option key={branch.id} value={branch.id}>{branch.name}</option>)}<option value="unassigned">Unassigned</option></select></label><label className="kds-search"><Search size={14}/><input value={kitchenSearch} onChange={event=>setKitchenSearch(event.target.value)} placeholder="Search ticket or dish…"/></label><button className={priorityOnly?"kds-priority-filter active":"kds-priority-filter"} aria-pressed={priorityOnly} onClick={()=>setPriorityOnly(value=>!value)}>Priority only</button></div></div>
      <div className="kds-station-window"><div className="kds-station-window-head"><div><span className="kds-eyebrow">WORK WINDOW</span><strong>Select your station</strong></div><span>{stationFilter==="all"?"All stations":stations.find(station=>station.id===stationFilter)?.name ?? "Station"}</span></div><div className="kds-tabs">{canManage && <button className={stationFilter==="all"?"active":""} onClick={()=>setStationFilter("all")}>All stations</button>}{stations.filter(station=>!stationAssignmentsConfigured || assignedStationIds.includes(station.id)).map(station=><button key={station.id} className={stationFilter===station.id?"active":""} onClick={()=>{setStationFilter(station.id);setShowPreviousOrders(false);}}>{station.name}</button>)}</div></div>
      {canManage && stationStaff.length>0 && <section className="kds-staff-panel"><div className="kds-staff-panel-head"><div><span className="kds-eyebrow">TEAM ACCESS</span><strong>Station staff assignments</strong></div><small>Only assigned stations appear in a kitchen staff login</small></div><div className="kds-staff-grid">{stationStaff.map(member=><article key={member.user_id}><div><strong>{member.display_name}</strong><small>Kitchen staff</small></div><div className="kds-staff-stations">{stations.map(station=>{const assigned=member.station_ids.includes(station.id);return <button key={station.id} className={assigned?"assigned":""} disabled={busy===`${member.user_id}-${station.id}`} onClick={()=>void toggleStationAssignment(member.user_id,station.id,assigned)}>{assigned?"✓ ":"＋"}{station.name}</button>;})}</div></article>)}</div></section>}
      <div id="history" className="kds-history-toggle"><button className={showPreviousOrders?"active":""} onClick={()=>{const next=!showPreviousOrders;setShowPreviousOrders(next);if(next)void loadPreviousOrders();}}><Clock3 size={15}/> Completed history</button><span>Finished dishes and staff activity for this station</span></div>
      {showPreviousOrders ? <section className="kds-history-panel">{historyLoading?<div className="kds-empty"><LoaderCircle className="kds-spin" size={22}/>Loading history…</div>:previousOrders.length===0?<div className="kds-empty"><Clock3 size={25}/><strong>No completed dishes yet</strong><span>Completed station work will appear here with staff names.</span></div>:previousOrders.map(row=><article key={row.order_item_id} className="kds-history-row"><div><strong>#{row.order_no} · {row.dish_name}</strong><small>{row.table_code||"Takeaway"} · {row.quantity}× · {row.staff_name}</small></div><span>{row.completed_at?new Date(row.completed_at).toLocaleString("en-IN",{timeZone}):"Completed"}</span></article>)}</section> :
      loading ? <div className="kds-empty"><LoaderCircle className="kds-spin" size={24}/> Loading kitchen queue…</div> :
      stations.length===0 ? <div className="kds-empty"><ChefHat size={30}/><strong>Set up your kitchen stations</strong><span>Create stations such as Roti, Tandoor, Chinese or Beverages to organise incoming tickets.</span><button onClick={()=>setShowStationForm(true)}>Create first station</button></div> :
      stationFilter==="none" ? <div className="kds-empty"><ChefHat size={28}/><strong>No station assigned yet</strong><span>Ask your kitchen manager to assign your account to a station.</span></div> :
      <section className="kds-workflow">
        <div className="kds-lane-tabs" role="tablist" aria-label="Kitchen order stages">
          <button id="new" type="button" role="tab" aria-selected={activeLane==="new"} className={activeLane==="new"?"active lane-new":"lane-new"} onClick={()=>setActiveLane("new")}><span className="kds-lane-label"><ClipboardList size={18}/><span>New orders</span></span><b>{laneCount("new")}</b></button>
          <button id="preparing" type="button" role="tab" aria-selected={activeLane==="preparing"} className={activeLane==="preparing"?"active lane-preparing":"lane-preparing"} onClick={()=>setActiveLane("preparing")}><span className="kds-lane-label"><CookingPot size={18}/><span>Preparing</span></span><b>{laneCount("preparing")}</b></button>
          <button id="overdue" type="button" role="tab" aria-selected={activeLane==="overdue"} className={activeLane==="overdue"?"active lane-overdue":"lane-overdue"} onClick={()=>setActiveLane("overdue")}><span className="kds-lane-label"><Timer size={18}/><span>Overdue</span></span><b>{laneCount("overdue")}</b></button>
          <button id="ready" type="button" role="tab" aria-selected={activeLane==="ready"} className={activeLane==="ready"?"active lane-ready":"lane-ready"} onClick={()=>setActiveLane("ready")}><span className="kds-lane-label"><CheckCircle2 size={18}/><span>Ready for service</span></span><b>{laneCount("ready")}</b></button>
        </div>
        {laneOrders.length===0 ? <div className="kds-empty"><Check size={28}/><strong>{activeLane==="new"?"No new orders":activeLane==="preparing"?"Nothing within prep time":activeLane==="overdue"?"No overdue dishes":"Nothing waiting to be served"}</strong><span>New dishes will appear here automatically when their status changes.</span></div> :
        <div className="kds-ticket-grid">{laneOrders.map(order=>{
          const orderItems=laneItems(order.id,activeLane);
          const orderItemsForTimer=items.filter(item=>item.order_id===order.id);
          const ageMinutes=Math.max(0,Math.floor((clockNow-Date.parse(order.confirmed_at??order.created_at))/60000));
          const prepTargetMinutes=Math.max(1,...orderItems.map(item=>item.prep_minutes_snapshot??15));
          const prepRatio=Math.max(0,...orderItemsForTimer.filter(item=>itemStatus(item.id)==="preparing").map(item=>ageMinutes/Math.max(1,item.prep_minutes_snapshot??15)));
          const lateByMinutes=Math.max(0,...orderItems.map(item=>ageMinutes-Math.max(1,item.prep_minutes_snapshot??15)));
          const ageTone=prepRatio>=1.5?"critical":prepRatio>=1.15?"late":prepRatio>=0.85?"warm":"fresh";
          return <article className={`kds-ticket kds-ticket-modern age-${ageTone} lane-${activeLane} ${order.priority?"priority":""}`} key={order.id}>
            <div className="kds-ticket-head"><div><span className="kds-ticket-number">#{order.order_no}</span>{order.priority&&<i className="kds-priority">PRIORITY</i>}</div><div className="kds-ticket-head-actions"><span className="kds-ticket-time"><Clock3 size={13}/>{elapsed(order.confirmed_at??order.created_at)}</span><span className="kds-ticket-target">Target {prepTargetMinutes}m</span>{lateByMinutes>0&&<span className="kds-ticket-overdue">Late {lateByMinutes}m</span>}</div></div>
            <div className="kds-ticket-table">{order.table_code ? `TABLE ${order.table_code}` : "TAKEAWAY"} <small>{order.branch_id ? branches.find(branch=>branch.id===order.branch_id)?.name ?? "Other branch" : "Unassigned branch"}</small></div>
            <div className="kds-ticket-items">{orderItems.map(item=>{const state=itemStatus(item.id);return <div className={`kds-line kds-line-${state}`} key={item.id}>
              <strong>{item.quantity}×</strong><div className="kds-dish-detail"><b>{item.name_snapshot}</b>
                {item.variant_name_snapshot&&<small className="kds-customization"><span>Variant</span>{item.variant_name_snapshot}</small>}
                {item.instructions&&<small className="kds-instructions"><span>Customization / Note</span>{item.instructions}</small>}
                <small className="kds-item-status">{state==="accepted"?"NEW ORDER":state==="preparing"?"PREPARING":"READY · TO BE SERVED"}</small>
              </div>
              {activeLane==="ready"?<span className="kds-waiter-handoff"><Check size={13}/> Ready · waiting for service</span>:<button className={activeLane==="new"?"kds-start-action":"kds-ready-action"} disabled={busy===item.id} onClick={()=>void changeItemStatus(item,activeLane==="new"?"preparing":"ready")}>{busy===item.id?<LoaderCircle size={14}/>:<Check size={14}/>} {busy===item.id?"Updating…":activeLane==="new"?"Start cooking":"Mark ready"}</button>}
            </div>;})}</div>
            {order.notes&&<div className="kds-ticket-note"><b>Order note</b>{order.notes}</div>}
            <div className="kds-ticket-footer"><span>{orderItems.length} dish{orderItems.length===1?"":"es"} in this station</span><div className="kds-ticket-footer-actions"><button type="button" onClick={()=>announceKitchenOrder(order,items.filter(item=>item.order_id===order.id),true)}><AudioLines size={13}/> Speak order</button><button type="button" onClick={()=>printKitchenTicket(order,stationFilter==="all"?undefined:stationFilter)}><Printer size={13}/> Print ticket</button></div></div>
          </article>;
        })}</div>}
      </section>}
      <footer className="kds-footer"><span>TapMenu · Kitchen operations</span><span>Updates are validated by Supabase kitchen permissions.</span></footer>
    </div>
  </main>;
}
