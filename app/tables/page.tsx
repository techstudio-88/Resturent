"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Armchair, Check, CirclePlus, Clock3, LoaderCircle, MapPin, Plus, RefreshCw, Search, Users, Utensils, Copy, ExternalLink, QrCode, Pencil, X } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { QRCodeSVG } from "qrcode.react";
import type { Tables } from "@/types/database";
import { PortalMobileNav } from "@/components/portal-navigation";

type Membership = { restaurant_id: string; name: string; role: string; slug?: string };
type Branch = Tables<"branches">;
type DiningTable = Tables<"tables">;
type ActiveOrder = { id: string; table_id: string | null; status: string; created_at: string; confirmed_at: string | null; order_no: number; total_paise: number; payment_status: string; table_code: string };
type FloorOrderItem = { id: string; order_id: string; name_snapshot: string; quantity: number; line_total_paise: number; prep_minutes_snapshot: number };
type FloorMenuItem = { id: string; name: string; base_price_paise: number };
type NfcCard = Tables<"nfc_cards">;
const terminal = ["completed", "cancelled", "rejected"];

function getSeatLayout(count: number) {
 const total=Math.max(1,Math.min(30,count));
 if(total===3)return Array.from({length:total},(_,i)=>{const a=(-90+i*120)*Math.PI/180;return{x:Math.round(Math.cos(a)*47),y:Math.round(Math.sin(a)*47)}});
 if(total===4)return[{x:-48,y:-31},{x:48,y:-31},{x:48,y:31},{x:-48,y:31}];
 const w=58,h=34,p=2*(w+h);
 return Array.from({length:total},(_,i)=>{let d=i/total*p;if(d<=2*w)return{x:Math.round(-w+d),y:-h};d-=2*w;if(d<=2*h)return{x:w,y:Math.round(-h+d)};d-=2*h;if(d<=2*w)return{x:Math.round(w-d),y:h};d-=2*w;return{x:-w,y:Math.round(h-d)}});
}
const money = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(paise / 100);

export default function TablesPage() {
  const router = useRouter();
  const [restaurant, setRestaurant] = useState<Membership | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [orders, setOrders] = useState<ActiveOrder[]>([]);
  const [orderItems, setOrderItems] = useState<FloorOrderItem[]>([]);
  const [availableMenuItems, setAvailableMenuItems] = useState<FloorMenuItem[]>([]);
  const [selectedMenuItem, setSelectedMenuItem] = useState("");
  const [itemQuantity, setItemQuantity] = useState("1");
  const [waterPriceMode, setWaterPriceMode] = useState<"free" | "20" | "30" | "custom">("20");
  const [customWaterPrice, setCustomWaterPrice] = useState("40");
  const [waterQuantity, setWaterQuantity] = useState("1");
  const [billBusy, setBillBusy] = useState(false);
  const [nfcCards, setNfcCards] = useState<NfcCard[]>([]);
  const [branchId, setBranchId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showBranchForm, setShowBranchForm] = useState(false);
  const [showTableForm, setShowTableForm] = useState(false);
  const [branchName, setBranchName] = useState("");
  const [branchAddress, setBranchAddress] = useState("");
  const [branchPhone, setBranchPhone] = useState("");
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [tableCode, setTableCode] = useState("");
  const [editingTable, setEditingTable] = useState<DiningTable | null>(null);
  const [tableLabel, setTableLabel] = useState("");
  const [seats, setSeats] = useState("4");
  const [filter, setFilter] = useState("all");
  const [tableSearch, setTableSearch] = useState("");
  const [copiedTable, setCopiedTable] = useState("");
  const [qrTable, setQrTable] = useState<DiningTable | null>(null);
  const [selectedTable, setSelectedTable] = useState<DiningTable | null>(null);
  const autoOpenedTableRef = useRef(false);
  const [showQrSheet, setShowQrSheet] = useState(false);
  const [realtimeStatus, setRealtimeStatus] = useState<"connecting" | "live" | "offline">("connecting");

  const canManage = ["owner", "manager"].includes(restaurant?.role ?? "");
  function guestTableUrl(table: DiningTable) { const token = nfcCards.find(card => card.table_id === table.id)?.token; return "/order/" + restaurant?.slug + "?table=" + encodeURIComponent(table.code) + (token ? "&card=" + encodeURIComponent(token) : ""); }
  const loadFloor = useCallback(async (silent = false) => {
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
    const [branchResult, tableResult, orderResult, cardResult, menuResult] = await Promise.all([
      supabase.from("branches").select("*").eq("restaurant_id", current.restaurant_id).eq("active", true).order("created_at"),
      supabase.from("tables").select("*").eq("restaurant_id", current.restaurant_id).order("code"),
      supabase.from("orders").select("id,table_id,status,created_at,confirmed_at,order_no,total_paise,payment_status,table_code").eq("restaurant_id", current.restaurant_id).not("table_id", "is", null).not("status", "in", "(completed,cancelled,rejected,expired)").order("created_at", { ascending: false }).limit(250),
      supabase.from("nfc_cards").select("*").eq("restaurant_id", current.restaurant_id).eq("active", true),
      supabase.from("menu_items").select("id,name,base_price_paise").eq("restaurant_id", current.restaurant_id).eq("available", true).order("name").limit(300),
    ]);
    if (branchResult.error || tableResult.error || orderResult.error || cardResult.error || menuResult.error) {
      setError(branchResult.error?.message || tableResult.error?.message || orderResult.error?.message || cardResult.error?.message || menuResult.error?.message || "Unable to load floor data.");
      setLoading(false); return;
    }
    const branchRows = (branchResult.data ?? []) as Branch[];
    const tableRows = (tableResult.data ?? []) as DiningTable[];
    let cardRows = (cardResult.data ?? []) as NfcCard[];
    const missingCards = tableRows.filter(table => table.active && !cardRows.some(card => card.table_id === table.id));
    if (missingCards.length && ["owner", "manager"].includes(current.role)) {
      const { data: createdCards, error: cardCreateError } = await supabase.from("nfc_cards").insert(missingCards.map(table => ({ restaurant_id: current.restaurant_id, table_id: table.id, label: table.label || "Table " + table.code, token: crypto.randomUUID(), active: true }))).select("*");
      if (cardCreateError) setNotice("Guest service QR tokens could not be provisioned: " + cardCreateError.message);
      else cardRows = [...cardRows, ...((createdCards ?? []) as NfcCard[])];
    }
    setNfcCards(cardRows);
    setBranches(branchRows);
    setTables(tableRows);
    const activeOrderRows = (orderResult.data ?? []) as ActiveOrder[];
    setOrders(activeOrderRows);
    setAvailableMenuItems((menuResult.data ?? []) as FloorMenuItem[]);
    if (activeOrderRows.length) {
      const itemResult = await supabase.from("order_items").select("id,order_id,name_snapshot,quantity,line_total_paise,prep_minutes_snapshot").eq("restaurant_id", current.restaurant_id).in("order_id", activeOrderRows.map(order => order.id));
      if (itemResult.error) { setError(itemResult.error.message); setLoading(false); return; }
      setOrderItems((itemResult.data ?? []) as FloorOrderItem[]);
    } else setOrderItems([]);
    setBranchId((currentId) => branchRows.some(branch => branch.id === currentId) ? currentId : branchRows[0]?.id ?? "");
    setLoading(false);
  }, [router]);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { router.replace("/login"); return; }
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) router.replace("/login");
      else void loadFloor();
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) router.replace("/login");
    });
    return () => subscription.unsubscribe();
  }, [loadFloor, router]);

  useEffect(() => {
    if (loading || autoOpenedTableRef.current || typeof window === "undefined") return;
    const requestedCode = new URLSearchParams(window.location.search).get("table")?.trim().toLowerCase();
    if (!requestedCode) return;
    const requestedTable = tables.find(table => table.code.toLowerCase() === requestedCode);
    if (requestedTable) { setSelectedTable(requestedTable); autoOpenedTableRef.current = true; }
  }, [loading, tables]);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    const restaurantId = restaurant?.restaurant_id;
    if (!supabase || !restaurantId) return;
    setRealtimeStatus("connecting");
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => { void loadFloor(true); }, 180);
    };
    const channel = supabase.channel(`floor-live-${restaurantId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `restaurant_id=eq.${restaurantId}` }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "tables", filter: `restaurant_id=eq.${restaurantId}` }, scheduleRefresh)
      .subscribe(status => {
        setRealtimeStatus(status === "SUBSCRIBED" ? "live" : status === "CHANNEL_ERROR" || status === "TIMED_OUT" ? "offline" : "connecting");
      });
    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      void supabase.removeChannel(channel);
    };
  }, [restaurant?.restaurant_id, loadFloor]);

  const activeOrders = useMemo(() => orders.filter(order => !terminal.includes(order.status)), [orders]);
  const occupiedIds = useMemo(() => new Set(activeOrders.map(order => order.table_id).filter(Boolean)), [activeOrders]);
  const visibleTables = useMemo(() => tables.filter(table =>
    (branchId === "" || table.branch_id === branchId) &&
    (filter === "all" || (filter === "occupied" ? table.active && occupiedIds.has(table.id) : filter === "available" ? table.active && !occupiedIds.has(table.id) : !table.active)) &&
    ((table.code+" "+(table.label??"")).toLowerCase().includes(tableSearch.trim().toLowerCase()))
  ), [tables, branchId, filter, tableSearch, occupiedIds]);
  const branchTables = tables.filter(table => branchId === "" || table.branch_id === branchId);
  const occupiedCount = branchTables.filter(table => occupiedIds.has(table.id)).length;
  const getFloorStatus = (table: DiningTable) => {
    const order = activeOrders.find(row => row.table_id === table.id) ?? null;
    const serviceStatus = table.service_status ?? "ready";
    let key = "free";
    let label = "Available";
    if (!table.active) { key = "paused"; label = "Paused"; }
    else if (order?.status === "pending_confirmation") { key = "awaiting"; label = "Awaiting waiter"; }
    else if (order?.status === "placed") { key = "placed"; label = "Order placed"; }
    else if (order?.status === "accepted") { key = "accepted"; label = "Accepted"; }
    else if (order?.status === "preparing") { key = "preparing"; label = "Preparing"; }
    else if (order?.status === "ready") { key = "ready"; label = "Ready"; }
    else if (order?.status === "served") { key = "served"; label = "Served"; }
    else if (serviceStatus === "cleaning") { key = "cleaning"; label = "Cleaning"; }
    const timerItems = order ? orderItems.filter(item => item.order_id === order.id) : [];
    const ageMinutes = order ? Math.max(0, Math.floor((Date.now() - Date.parse(order.confirmed_at ?? order.created_at)) / 60000)) : 0;
    const prepTargetMinutes = Math.max(1, ...timerItems.map(item => item.prep_minutes_snapshot ?? 15));
    const ratio = order && ["accepted", "preparing"].includes(order.status) ? ageMinutes / prepTargetMinutes : 0;
    const ageTone = ratio >= 1.5 ? "critical" : ratio >= 1.15 ? "late" : ratio >= 0.85 ? "warm" : "fresh";
    return { key, label, order, ageTone, overdueMinutes: ratio >= 1 ? Math.max(1, ageMinutes - prepTargetMinutes) : 0 };
  };
  const totalSeats = branchTables.filter(table => table.active).reduce((sum, table) => sum + table.seats, 0);

  async function createBranch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !restaurant || !canManage) return;
    const normalizedName = branchName.trim().toLocaleLowerCase();
    if (!normalizedName) { setError("Enter a branch name."); return; }
    const duplicateBranch = branches.some(branch =>
      branch.id !== editingBranch?.id &&
      branch.name.trim().toLocaleLowerCase() === normalizedName
    );
    if (duplicateBranch) { setError("A branch with this name already exists in your restaurant."); return; }
    setSaving(true); setError(""); setNotice("");
    const values = { name: branchName.trim(), address: branchAddress.trim(), phone: branchPhone.trim() };
    const result = editingBranch
      ? await supabase.from("branches").update(values).eq("id", editingBranch.id).eq("restaurant_id", restaurant.restaurant_id).select("*").single()
      : await supabase.from("branches").insert({ restaurant_id: restaurant.restaurant_id, ...values }).select("*").single();
    setSaving(false);
    if (result.error) { setError(result.error.message); return; }
    const saved = result.data as Branch;
    setBranches(current => (editingBranch
      ? current.map(row => row.id === editingBranch.id ? saved : row)
      : [...current, saved]));
    setBranchId(saved.id);
    setBranchName(""); setBranchAddress(""); setBranchPhone(""); setEditingBranch(null); setShowBranchForm(false);
    setNotice(editingBranch ? "Branch details updated." : "Your branch is ready. You can now add dining tables.");
  }

  async function createTable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !restaurant || !branchId || !canManage) return;
    const code = tableCode.trim().toUpperCase();
    if (!code) { setError("Enter a table code."); return; }
    const duplicateTable = tables.some(table =>
      table.id !== editingTable?.id &&
      table.branch_id === branchId &&
      table.code.trim().toLocaleUpperCase() === code
    );
    if (duplicateTable) { setError("This table code is already used in the selected branch."); return; }
    setSaving(true); setError(""); setNotice("");
    const seatCount = Number(seats);
    if (!Number.isInteger(seatCount) || seatCount < 1 || seatCount > 30) { setError("Seats must be a whole number between 1 and 30."); return; }
    const values = {
      code, label: tableLabel.trim() || `Table ${code}`,
      seats: seatCount,
    };
    const result = editingTable
      ? await supabase.from("tables").update(values).eq("id", editingTable.id).eq("restaurant_id", restaurant.restaurant_id).select("*").single()
      : await supabase.from("tables").insert({ restaurant_id: restaurant.restaurant_id, branch_id: branchId, ...values }).select("*").single();
    setSaving(false);
    if (result.error) { setError(result.error.message); return; }
    setTables(current => (editingTable
      ? current.map(row => row.id === editingTable.id ? result.data as DiningTable : row)
      : [...current, result.data as DiningTable]).sort((a,b) => a.code.localeCompare(b.code)));
    setTableCode(""); setTableLabel(""); setSeats("4"); setEditingTable(null); setShowTableForm(false);
    setNotice(editingTable ? `Table ${code} updated.` : `Table ${code} added to your floor.`);
  }

  const selectedTableOrders = selectedTable ? activeOrders.filter(order => order.table_id === selectedTable.id).sort((a,b) => Date.parse(a.created_at)-Date.parse(b.created_at)) : [];
  const selectedTableTotal = selectedTableOrders.reduce((sum,order) => sum + order.total_paise,0);
  const selectedTableDue = selectedTableOrders.reduce((sum,order) => sum + (order.payment_status === "paid" ? 0 : order.total_paise),0);
  const canSettleBill = ["owner","manager","cashier"].includes(restaurant?.role ?? "");

  async function addItemToTableBill() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !selectedTable || !selectedMenuItem || billBusy) return;
    const targetOrder = [...selectedTableOrders].reverse().find(order => order.payment_status !== "paid");
    if (!targetOrder) { setError("There is no unpaid running order on this table. Place a new table order first."); return; }
    const quantity = Number(itemQuantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) { setError("Quantity must be between 1 and 50."); return; }
    setBillBusy(true); setError(""); setNotice("");
    const { data, error: addError } = await supabase.rpc("staff_add_item_to_table_order", { p_order_id: targetOrder.id, p_menu_item_id: selectedMenuItem, p_quantity: quantity });
    setBillBusy(false);
    if (addError) { setError(addError.message); return; }
    const result = data as { item_name?: string; order_no?: number } | null;
    setNotice((result?.item_name ?? "Item") + " added to Order #" + (result?.order_no ?? targetOrder.order_no) + ".");
    setSelectedMenuItem(""); setItemQuantity("1");
    await loadFloor(true);
  }

  async function addWaterBottleToTableBill() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !selectedTable || billBusy) return;
    const targetOrder = [...selectedTableOrders].reverse().find(order => order.payment_status !== "paid");
    if (!targetOrder) { setError("There is no unpaid running order on this table. Place a new table order first."); return; }
    const quantity = Number(waterQuantity);
    const customRupees = Number(customWaterPrice);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) { setError("Quantity must be between 1 and 50."); return; }
    if (waterPriceMode === "custom" && (!Number.isFinite(customRupees) || customRupees < 0 || customRupees > 100000 || !(/^[0-9]+([.][0-9]{1,2})?$/.test(customWaterPrice.trim())))) { setError("Enter a valid custom water bottle price."); return; }
    const pricePaise = waterPriceMode === "free" ? 0 : waterPriceMode === "20" ? 2000 : waterPriceMode === "30" ? 3000 : Math.round(customRupees * 100);
    setBillBusy(true); setError(""); setNotice("");
    const { data, error: addError } = await supabase.rpc("staff_add_water_bottle_to_table_order", { p_order_id: targetOrder.id, p_price_paise: pricePaise, p_quantity: quantity });
    setBillBusy(false);
    if (addError) { setError(addError.message); return; }
    const result = data as { item_name?: string; order_no?: number } | null;
    setNotice((result?.item_name ?? "Water bottle") + " added to Order #" + (result?.order_no ?? targetOrder.order_no) + ".");
    setWaterQuantity("1");
    await loadFloor(true);
  }

  async function settleTableBill() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !selectedTable || !canSettleBill || billBusy) return;
    const unpaid = selectedTableOrders.filter(order => order.payment_status !== "paid");
    if (!unpaid.length) { setNotice("All running orders on this table are already marked paid."); return; }
    if (!window.confirm("Confirm payment received for the full bill of " + money(selectedTableTotal) + " at Table " + selectedTable.code + "?")) return;
    setBillBusy(true); setError(""); setNotice("");
    for (const order of unpaid) {
      const { error: paymentError } = await supabase.rpc("staff_mark_order_paid", { p_order_id: order.id });
      if (paymentError) { setBillBusy(false); setError("Payment update stopped at Order #" + order.order_no + ": " + paymentError.message); await loadFloor(true); return; }
      if (order.status === "served") {
        const { error: closeError } = await supabase.rpc("staff_change_order_status", { p_order_id: order.id, p_to_status: "completed", p_note: "Table bill settled" });
        if (closeError) { setBillBusy(false); setError("Payment saved, but Order #" + order.order_no + " still needs to be closed: " + closeError.message); await loadFloor(true); return; }
      }
    }
    setBillBusy(false); setNotice("Table bill payment recorded. Served orders have been closed; unfinished orders remain in the live queue.");
    await loadFloor(true);
  }

  async function setTableCleaning(table: DiningTable, serviceStatus: "ready" | "cleaning") {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !canManage || !restaurant) return;
    setSaving(true); setError(""); setNotice("");
    const { data, error: updateError } = await supabase.from("tables")
      .update({ service_status: serviceStatus })
      .eq("id", table.id).eq("restaurant_id", restaurant.restaurant_id)
      .select("id,service_status").maybeSingle();
    setSaving(false);
    if (updateError) { setError(updateError.message); return; }
    if (!data) { setError("Table status was not changed. Check your workspace permissions."); return; }
    setTables(current => current.map(row => row.id === table.id ? { ...row, service_status: data.service_status } : row));
    setNotice(serviceStatus === "cleaning" ? `${table.label || "Table " + table.code} marked for cleaning.` : `${table.label || "Table " + table.code} marked ready for guests.`);
  }

  async function toggleTable(table: DiningTable) {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !canManage) return;
    setSaving(true); setError(""); setNotice("");
    const { data, error: updateError } = await supabase.from("tables").update({ active: !table.active }).eq("id", table.id).eq("restaurant_id", restaurant?.restaurant_id ?? "").select("id,active").maybeSingle();
    setSaving(false);
    if (updateError) { setError(updateError.message); return; }
    if (!data) { setError("No table was updated. Your account may not have permission to change this table."); return; }
    setTables(current => current.map(row => row.id === table.id ? { ...row, active: data.active } : row));
    setNotice(`${table.label || table.code} ${data.active ? "activated" : "paused"}.`);
  }

  return <main className="floor-page">
    <header className="floor-topbar"><button onClick={() => router.push("/")}><ArrowLeft size={17}/> Workspace</button><div className="floor-brand"><span><Utensils size={16}/></span> tapmenu<span>.</span></div><div className="floor-restaurant">{restaurant?.name ?? "Restaurant workspace"}</div></header>
    <div className="floor-content">
      <div className="floor-heading"><div><div className="floor-eyebrow">WORKSPACE / FLOOR MANAGEMENT</div><h1>Your floor, <em>beautifully organised.</em></h1><p>Manage branches and dining tables · {realtimeStatus === "live" ? "Live occupancy connected" : realtimeStatus === "offline" ? "Live updates unavailable · use refresh" : "Connecting live occupancy…"}</p></div><button className="floor-refresh" onClick={() => void loadFloor()} disabled={loading}><RefreshCw size={15}/> Refresh</button></div>
      {error && <div className="floor-alert error">{error}</div>}
      {notice && <div className="floor-alert success"><Check size={15}/>{notice}</div>}
      <div className="floor-stats">
        <article><span>TABLES IN VIEW</span><strong>{loading ? "—" : branchTables.length}</strong><small>Configured tables</small></article>
        <article><span>OCCUPIED NOW</span><strong>{loading ? "—" : occupiedCount}</strong><small>With an active order</small></article>
        <article><span>AVAILABLE</span><strong>{loading ? "—" : Math.max(0, branchTables.filter(t=>t.active).length-occupiedCount)}</strong><small>Ready for guests</small></article>
        <article><span>SEATING CAPACITY</span><strong>{loading ? "—" : totalSeats}</strong><small>Active seats</small></article>
      </div>
      <section className="floor-panel">
        <div className="floor-panel-head"><div><span className="floor-kicker">YOUR LOCATIONS</span><h2>Branches & dining floor</h2><p>Each table belongs to a branch in your restaurant.</p></div><div className="floor-actions">{canManage && <button className="floor-secondary" onClick={()=>{setEditingBranch(null);setBranchName("");setBranchAddress("");setBranchPhone("");setShowBranchForm(v=>!v);}}><MapPin size={15}/> Add branch</button>}{canManage && branches.length>0 && <button className="floor-primary" onClick={()=>{setEditingTable(null);setTableCode("");setTableLabel("");setSeats("4");setShowTableForm(v=>!v);}}><Plus size={16}/> Add table</button>}{restaurant?.slug&&branchTables.some(table=>table.active)&&<button className="floor-secondary" onClick={()=>setShowQrSheet(true)}><QrCode size={15}/> Print branch QR set</button>}</div></div>
        {showBranchForm && <form className="floor-form" onSubmit={createBranch}><label>{editingBranch?"Edit branch name":"Branch name"}<input required value={branchName} onChange={e=>setBranchName(e.target.value)} placeholder="e.g. Main dining room" maxLength={120}/></label><label>Address (optional)<input value={branchAddress} onChange={e=>setBranchAddress(e.target.value)} placeholder="Street, city"/></label><label>Phone (optional)<input value={branchPhone} onChange={e=>setBranchPhone(e.target.value)} placeholder="Branch contact number" maxLength={20}/></label><button disabled={saving}>{saving ? "Saving…" : editingBranch ? "Save branch" : "Create branch"}</button>{editingBranch && <button type="button" className="floor-secondary" onClick={()=>{setEditingBranch(null);setShowBranchForm(false);setBranchName("");setBranchAddress("");setBranchPhone("");}}><X size={14}/> Cancel</button>}</form>}
        {branches.length>0 && <div className="floor-branch-tabs">{branches.map(branch=><button key={branch.id} className={branchId===branch.id?"selected":""} onClick={()=>setBranchId(branch.id)}><MapPin size={14}/>{branch.name}</button>)}{canManage && branches.find(branch=>branch.id===branchId) && <button type="button" onClick={()=>{const branch=branches.find(row=>row.id===branchId)!;setEditingBranch(branch);setBranchName(branch.name);setBranchAddress(branch.address);setBranchPhone(branch.phone);setShowBranchForm(true);}}><Pencil size={13}/> Edit selected branch</button>}</div>}
        {showTableForm && branches.length>0 && <form className="floor-form table-form" onSubmit={createTable}><label>{editingTable?"Edit table code":"Table code"}<input required value={tableCode} onChange={e=>setTableCode(e.target.value)} placeholder="e.g. T01" maxLength={16} autoCapitalize="characters"/></label><label>Display name<input value={tableLabel} onChange={e=>setTableLabel(e.target.value)} placeholder="Window seat"/></label><label>Seats<input type="number" min="1" max="30" value={seats} onChange={e=>setSeats(e.target.value)}/></label><button disabled={saving}>{saving ? "Saving…" : editingTable ? "Save table" : "Add dining table"}</button>{editingTable && <button type="button" className="floor-secondary" onClick={()=>{setEditingTable(null);setShowTableForm(false);setTableCode("");setTableLabel("");setSeats("4");}}><X size={14}/> Cancel</button>}</form>}
        {branches.length===0 && !loading ? <div className="floor-empty"><div><MapPin size={25}/></div><strong>Start with your first branch</strong><span>Your tables need a branch to belong to. Create your restaurant’s first location to set up the floor.</span>{canManage ? <button onClick={()=>setShowBranchForm(true)}><Plus size={15}/> Create first branch</button> : <small>Ask an owner or manager to create the first branch.</small>}</div> :
        <><div className="floor-toolbar"><div className="floor-filters">{[["all","All tables"],["occupied","Occupied"],["available","Available"],["paused","Paused"]].map(([value,label])=><button key={value} className={filter===value?"active":""} onClick={()=>setFilter(value)}>{label}</button>)}</div><label className="floor-table-search"><Search size={14}/><input value={tableSearch} onChange={e=>setTableSearch(e.target.value)} placeholder="Search table code or name…"/></label><span>{visibleTables.length} tables</span></div>
        {loading ? <div className="floor-loading"><LoaderCircle size={20}/> Loading floor plan…</div> : visibleTables.length===0 ? <div className="floor-empty compact"><div><Armchair size={24}/></div><strong>No tables in this view</strong><span>Add a table to begin managing this floor.</span>{canManage && <button onClick={()=>setShowTableForm(true)}><Plus size={15}/> Add first table</button>}</div> :
        <><div className="floor-map-heading"><div><span className="floor-kicker">LIVE FLOOR MAP</span><h3>Dining room layout</h3><p>Table status updates live from active orders</p></div><div className="floor-map-legend"><span><i className="free-dot"/>Available</span><span><i className="awaiting-dot"/>Awaiting</span><span><i className="preparing-dot"/>Preparing</span><span><i className="ready-dot"/>Ready</span><span><i className="cleaning-dot"/>Cleaning</span><span><i className="paused-dot"/>Paused</span></div></div>
        <div className="floor-table-grid floor-map-grid">{visibleTables.map(table=>{const floorStatus=getFloorStatus(table);const occupied=Boolean(floorStatus.order);const order=floorStatus.order;const paused=!table.active;const seatCount=Math.min(10,Math.max(1,table.seats));return <article key={table.id} className={`floor-table-card floor-map-card status-${floorStatus.key} age-${floorStatus.ageTone} ${occupied?"occupied":""} ${paused?"paused":""}`}>
          <div className="floor-map-status"><span className={`floor-map-live-dot ${floorStatus.key}`}/><span>{floorStatus.label}</span><span className="floor-map-number">#{table.code}</span></div>
          <button type="button" className="floor-table-stage" aria-label={"View "+(table.label || "Table "+table.code)+" details"} onClick={()=>setSelectedTable(table)}><div className="floor-seat-ring">{getSeatLayout(table.seats).map((position,seat)=><i key={seat} style={{left:position.x,top:position.y}} aria-hidden="true"/>)}</div><div className={`floor-table-surface ${table.seats>=5?"rect":table.seats===4?"square":"round"}`}><strong>{table.code}</strong><small>{table.seats} seats</small></div>{occupied&&<span className="floor-table-order-badge">LIVE</span>}</button>
          <div className="floor-map-card-title"><h3>{table.label || `Table ${table.code}`}</h3><span>{order?`Order #${order.order_no} · ${order.status.replaceAll("_"," ")}`:paused?"Not in service":floorStatus.label}</span>{floorStatus.overdueMinutes>0&&<small className="floor-table-overdue">{floorStatus.overdueMinutes}m over prep target</small>}</div>
          <div className="floor-map-actions"><button className="floor-toggle" disabled={saving || occupied} onClick={()=>{setEditingTable(table);setTableCode(table.code);setTableLabel(table.label);setSeats(String(table.seats));setShowTableForm(true);}}><Pencil size={13}/> Edit</button><button className="floor-toggle" disabled={!restaurant?.slug} onClick={()=>setQrTable(table)}><QrCode size={13}/> QR</button><a className="floor-toggle" href={restaurant?.slug?guestTableUrl(table):undefined} target="_blank" rel="noreferrer"><ExternalLink size={13}/> Menu</a></div>
          <div className="floor-map-more"><button className="floor-toggle" disabled={!restaurant?.slug} onClick={()=>{const link=window.location.origin+guestTableUrl(table);void navigator.clipboard.writeText(link).then(()=>{setCopiedTable(table.id);setNotice("Guest menu link copied for "+table.label+".");}).catch(()=>setError("Could not copy the link on this device."));}}><Copy size={13}/> {copiedTable===table.id?"Copied":"Copy link"}</button>{canManage&&!occupied&&table.active&&<button className="floor-toggle floor-clean-toggle" disabled={saving} onClick={()=>void setTableCleaning(table,floorStatus.key==="cleaning"?"ready":"cleaning")}>{floorStatus.key==="cleaning"?"Mark clean":"Start cleaning"}</button>}{canManage&&<button className="floor-toggle" disabled={saving||occupied} onClick={()=>void toggleTable(table)}>{table.active?"Pause":"Activate"}</button>}</div>
        </article>})}</div></>}</>}
      </section>
      <div className="floor-footnote">Occupancy is calculated from live orders linked to each table. Tables with active orders cannot be paused.</div>
    </div>
    {selectedTable && <div className="floor-detail-backdrop" onClick={()=>setSelectedTable(null)}><section className="floor-detail-sheet floor-bill-sheet" role="dialog" aria-modal="true" aria-label="Table bill" onClick={event=>event.stopPropagation()}>
      <div className="floor-detail-head"><div><span className="floor-kicker">TABLE BILL · LIVE</span><h2>{selectedTable.label || "Table "+selectedTable.code}</h2><p>Table {selectedTable.code} · {selectedTable.seats} seats · {selectedTableOrders.length} running orders</p></div><button type="button" onClick={()=>setSelectedTable(null)} aria-label="Close table details"><X size={18}/></button></div>
      <div className="floor-detail-status"><span className={`floor-map-live-dot ${selectedTableOrders.length?"busy":"free"}`}/><strong>{selectedTableOrders.length?"Running bill":"No running bill"}</strong><strong className="floor-bill-total">{money(selectedTableTotal)}<small>Bill total</small><small>Due {money(selectedTableDue)}</small></strong></div>
      {selectedTableOrders.length ? <div className="floor-bill-orders">{selectedTableOrders.map(order=><article className="floor-bill-order" key={order.id}>
        <div className="floor-bill-order-head"><strong>Order #{order.order_no}</strong><span className={order.payment_status==="paid"?"floor-bill-paid":"floor-bill-pending"}>{order.payment_status==="paid"?"Paid":"Payment pending"}</span><b>{money(order.total_paise)}</b></div>
        <small>{new Date(order.created_at).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short"})} · {order.status.replaceAll("_"," ")}</small>
        <div className="floor-bill-lines">{orderItems.filter(item=>item.order_id===order.id).map(item=><div key={item.id}><span>{item.quantity}× {item.name_snapshot}</span><b>{money(item.line_total_paise)}</b></div>)}</div>
      </article>)}</div> : <p className="floor-bill-empty">No running order is linked to this table.</p>}
      {selectedTableOrders.some(order=>order.payment_status!=="paid") && ["owner","manager","waiter"].includes(restaurant?.role??"") && <div className="floor-bill-add floor-water-add"><span className="floor-kicker">WATER BOTTLE · QUICK BILL ADD</span><div className="floor-water-price-options" role="group" aria-label="Water bottle price">{([{value:"free",label:"Free",price:"₹0"},{value:"20",label:"+₹20",price:"₹20"},{value:"30",label:"+₹30",price:"₹30"},{value:"custom",label:"Custom",price:"Set price"}] as const).map(option=><button type="button" key={option.value} className={waterPriceMode===option.value?"selected":""} aria-pressed={waterPriceMode===option.value} onClick={()=>setWaterPriceMode(option.value)}><strong>{option.label}</strong><small>{option.price}</small></button>)}</div>{waterPriceMode==="custom" && <label className="floor-water-custom">Custom price (₹)<input type="number" min="0" max="100000" step="0.01" value={customWaterPrice} onChange={event=>setCustomWaterPrice(event.target.value)} placeholder="Enter amount"/></label>}<div className="floor-water-quantity"><label>Quantity<input type="number" min="1" max="50" value={waterQuantity} onChange={event=>setWaterQuantity(event.target.value)}/></label><button className="floor-primary" disabled={billBusy} onClick={()=>void addWaterBottleToTableBill()}>{billBusy?"Saving…":"Add water to bill"}</button></div><small>Added to the latest unpaid running order for this table. It will appear in the order and payment history.</small></div>}
      {selectedTableOrders.some(order=>order.payment_status!=="paid") && ["owner","manager","waiter"].includes(restaurant?.role??"") && <div className="floor-bill-add"><span className="floor-kicker">ADD ITEM TO THIS TABLE BILL</span><div><select value={selectedMenuItem} onChange={e=>setSelectedMenuItem(e.target.value)}><option value="">Choose an available menu item</option>{availableMenuItems.map(item=><option key={item.id} value={item.id}>{item.name} · {money(item.base_price_paise)}</option>)}</select><input aria-label="Quantity" type="number" min="1" max="50" value={itemQuantity} onChange={e=>setItemQuantity(e.target.value)}/></div><button className="floor-primary" disabled={!selectedMenuItem||billBusy} onClick={()=>void addItemToTableBill()}>{billBusy?"Saving…":"Add item to bill"}</button><small>Simple available items only. Items with required variants/customizations must be added through the full order flow.</small></div>}
      {canSettleBill && selectedTableOrders.some(order=>order.payment_status!=="paid") && <button className="floor-primary floor-bill-pay" disabled={billBusy} onClick={()=>void settleTableBill()}>{billBusy?"Processing…":"Mark full table bill paid · "+money(selectedTableOrders.reduce((sum,order)=>sum+(order.payment_status==="paid"?0:order.total_paise),0))}</button>}
      <div className="floor-bill-history"><a href="/orders">Open order history & all orders</a></div>
      <div className="floor-detail-actions"><button className="floor-secondary" onClick={()=>{setQrTable(selectedTable);setSelectedTable(null);}} disabled={!restaurant?.slug}><QrCode size={15}/> View table QR</button><a className="floor-secondary" href={restaurant?.slug?"/order/"+restaurant.slug+"?table="+encodeURIComponent(selectedTable.code):undefined} target="_blank" rel="noreferrer"><ExternalLink size={15}/> Open guest menu</a></div>
    </section></div>}
    {showQrSheet && restaurant?.slug && <div className="floor-qr-sheet-backdrop" onClick={()=>setShowQrSheet(false)}><section className="floor-qr-sheet" onClick={event=>event.stopPropagation()}><div className="floor-qr-sheet-head"><div><div className="floor-qr-brand">tapmenu<span>.</span></div><h2>{restaurant.name} · {branches.find(branch=>branch.id===branchId)?.name ?? "Dining floor"}</h2><p>Table QR cards · scan to open the guest menu</p></div><button onClick={()=>setShowQrSheet(false)}>Close</button></div><div className="floor-qr-sheet-grid">{branchTables.filter(table=>table.active).map(table=><article className="floor-qr-sheet-card" key={table.id}><QRCodeSVG value={(typeof window!=="undefined"?window.location.origin:"https://tapmenu.in")+guestTableUrl(table)} size={124} level="H" includeMargin/><strong>{table.label||"Table "+table.code}</strong><small>TABLE {table.code} · {table.seats} seats</small></article>)}</div><div className="floor-qr-sheet-actions"><button onClick={()=>window.print()}>Print all QR cards</button><button onClick={()=>setShowQrSheet(false)}>Close</button></div></section></div>}
    {qrTable && restaurant?.slug && <div className="floor-qr-backdrop" onClick={()=>setQrTable(null)}><section className="floor-qr-modal" onClick={event=>event.stopPropagation()}><div className="floor-qr-brand">tapmenu<span>.</span></div><h2>{restaurant.name}</h2><p>{qrTable.label || "Table "+qrTable.code}</p><div className="floor-qr-art"><QRCodeSVG value={typeof window!=="undefined"?window.location.origin+guestTableUrl(qrTable):"https://tapmenu.in"+guestTableUrl(qrTable)} size={230} level="H" includeMargin /></div><strong>SCAN TO VIEW MENU & ORDER</strong><small>Table {qrTable.code} · {qrTable.seats} seats</small><div className="floor-qr-actions"><button onClick={()=>window.print()}>Print QR card</button><button onClick={()=>setQrTable(null)}>Close</button></div></section></div>}
  <PortalMobileNav />
  </main>;
}
