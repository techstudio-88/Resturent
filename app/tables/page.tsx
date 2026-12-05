"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Armchair, Check, CirclePlus, Clock3, LoaderCircle, MapPin, Plus, RefreshCw, Search, Users, Utensils, Copy, ExternalLink, QrCode, Pencil, X } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { QRCodeSVG } from "qrcode.react";
import type { Tables } from "@/types/database";
import { PortalMobileNav } from "@/components/portal-navigation";

type Membership = { restaurant_id: string; name: string; role: string; slug?: string };
type Branch = Tables<"branches">;
type DiningTable = Tables<"tables">;
type ActiveOrder = { table_id: string | null; status: string; created_at: string; order_no: number };
type NfcCard = Tables<"nfc_cards">;
const terminal = ["completed", "cancelled", "rejected"];

export default function TablesPage() {
  const router = useRouter();
  const [restaurant, setRestaurant] = useState<Membership | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [orders, setOrders] = useState<ActiveOrder[]>([]);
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
    const [branchResult, tableResult, orderResult, cardResult] = await Promise.all([
      supabase.from("branches").select("*").eq("restaurant_id", current.restaurant_id).eq("active", true).order("created_at"),
      supabase.from("tables").select("*").eq("restaurant_id", current.restaurant_id).order("code"),
      supabase.from("orders").select("table_id,status,created_at,order_no").eq("restaurant_id", current.restaurant_id).not("table_id", "is", null).not("status", "in", "(completed,cancelled,rejected)").order("created_at", { ascending: false }).limit(250),
      supabase.from("nfc_cards").select("*").eq("restaurant_id", current.restaurant_id).eq("active", true),
    ]);
    if (branchResult.error || tableResult.error || orderResult.error || cardResult.error) {
      setError(branchResult.error?.message || tableResult.error?.message || orderResult.error?.message || cardResult.error?.message || "Unable to load floor data.");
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
    setOrders((orderResult.data ?? []) as ActiveOrder[]);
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
        <><div className="floor-map-heading"><div><span className="floor-kicker">LIVE FLOOR MAP</span><h3>Dining room layout</h3><p>Table status updates live from active orders</p></div><div className="floor-map-legend"><span><i className="free-dot"/>Available</span><span><i className="busy-dot"/>Occupied</span><span><i className="paused-dot"/>Paused</span></div></div>
        <div className="floor-table-grid floor-map-grid">{visibleTables.map(table=>{const occupied=occupiedIds.has(table.id);const order=activeOrders.find(row=>row.table_id===table.id);const paused=!table.active;const seatCount=Math.min(10,Math.max(1,table.seats));return <article key={table.id} className={`floor-table-card floor-map-card ${occupied?"occupied":""} ${paused?"paused":""}`}>
          <div className="floor-map-status"><span className={`floor-map-live-dot ${paused?"paused":occupied?"busy":"free"}`}/><span>{paused?"Paused":occupied?"Dining":"Free"}</span><span className="floor-map-number">#{table.code}</span></div>
          <button type="button" className="floor-table-stage" aria-label={"View "+(table.label || "Table "+table.code)+" details"} onClick={()=>setSelectedTable(table)}><div className="floor-seat-ring">{Array.from({length:seatCount},(_,seat)=>{const angle=(360/seatCount)*seat;return <i key={seat} style={{transform:`rotate(${angle}deg) translateY(-43px) rotate(-${angle}deg)`}}/>})}</div><div className={`floor-table-surface ${table.seats>=6?"rect":table.seats===4?"square":"round"}`}><strong>{table.code}</strong><small>{table.seats} seats</small></div>{occupied&&<span className="floor-table-order-badge">LIVE</span>}</button>
          <div className="floor-map-card-title"><h3>{table.label || `Table ${table.code}`}</h3><span>{order?`Order #${order.order_no}`:paused?"Not in service":"Ready for guests"}</span></div>
          <div className="floor-map-actions"><button className="floor-toggle" disabled={saving || occupied} onClick={()=>{setEditingTable(table);setTableCode(table.code);setTableLabel(table.label);setSeats(String(table.seats));setShowTableForm(true);}}><Pencil size={13}/> Edit</button><button className="floor-toggle" disabled={!restaurant?.slug} onClick={()=>setQrTable(table)}><QrCode size={13}/> QR</button><a className="floor-toggle" href={restaurant?.slug?guestTableUrl(table):undefined} target="_blank" rel="noreferrer"><ExternalLink size={13}/> Menu</a></div>
          <div className="floor-map-more"><button className="floor-toggle" disabled={!restaurant?.slug} onClick={()=>{const link=window.location.origin+guestTableUrl(table);void navigator.clipboard.writeText(link).then(()=>{setCopiedTable(table.id);setNotice("Guest menu link copied for "+table.label+".");}).catch(()=>setError("Could not copy the link on this device."));}}><Copy size={13}/> {copiedTable===table.id?"Copied":"Copy link"}</button>{canManage&&<button className="floor-toggle" disabled={saving||occupied} onClick={()=>void toggleTable(table)}>{table.active?"Pause":"Activate"}</button>}</div>
        </article>})}</div></>}</>}
      </section>
      <div className="floor-footnote">Occupancy is calculated from live orders linked to each table. Tables with active orders cannot be paused.</div>
    </div>
    {selectedTable && <div className="floor-detail-backdrop" onClick={()=>setSelectedTable(null)}><section className="floor-detail-sheet" role="dialog" aria-modal="true" aria-label="Table details" onClick={event=>event.stopPropagation()}><div className="floor-detail-head"><div><span className="floor-kicker">TABLE DETAILS</span><h2>{selectedTable.label || "Table "+selectedTable.code}</h2><p>Table {selectedTable.code} · {selectedTable.seats} seats</p></div><button type="button" onClick={()=>setSelectedTable(null)} aria-label="Close table details"><X size={18}/></button></div><div className="floor-detail-status"><span className={`floor-map-live-dot ${!selectedTable.active?"paused":occupiedIds.has(selectedTable.id)?"busy":"free"}`}/><strong>{!selectedTable.active?"Paused":occupiedIds.has(selectedTable.id)?"Occupied":"Available"}</strong></div><div className="floor-detail-order"><span>ACTIVE ORDER</span>{activeOrders.find(row=>row.table_id===selectedTable.id)?<><strong>Order #{activeOrders.find(row=>row.table_id===selectedTable.id)?.order_no}</strong><small>Status: {activeOrders.find(row=>row.table_id===selectedTable.id)?.status.replace(/_/g," ")}</small><small>Started {new Date(activeOrders.find(row=>row.table_id===selectedTable.id)!.created_at).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short"})}</small></>:<p>No active order is linked to this table right now.</p>}</div><div className="floor-detail-actions"><button className="floor-primary" onClick={()=>{setQrTable(selectedTable);setSelectedTable(null);}} disabled={!restaurant?.slug}><QrCode size={15}/> View table QR</button><a className="floor-secondary" href={restaurant?.slug?"/order/"+restaurant.slug+"?table="+encodeURIComponent(selectedTable.code):undefined} target="_blank" rel="noreferrer"><ExternalLink size={15}/> Open guest menu</a><button className="floor-secondary" onClick={()=>{setEditingTable(selectedTable);setTableCode(selectedTable.code);setTableLabel(selectedTable.label);setSeats(String(selectedTable.seats));setShowTableForm(true);setSelectedTable(null);}} disabled={!canManage||occupiedIds.has(selectedTable.id)}><Pencil size={15}/> Edit table</button></div></section></div>}
    {showQrSheet && restaurant?.slug && <div className="floor-qr-sheet-backdrop" onClick={()=>setShowQrSheet(false)}><section className="floor-qr-sheet" onClick={event=>event.stopPropagation()}><div className="floor-qr-sheet-head"><div><div className="floor-qr-brand">tapmenu<span>.</span></div><h2>{restaurant.name} · {branches.find(branch=>branch.id===branchId)?.name ?? "Dining floor"}</h2><p>Table QR cards · scan to open the guest menu</p></div><button onClick={()=>setShowQrSheet(false)}>Close</button></div><div className="floor-qr-sheet-grid">{branchTables.filter(table=>table.active).map(table=><article className="floor-qr-sheet-card" key={table.id}><QRCodeSVG value={(typeof window!=="undefined"?window.location.origin:"https://tapmenu.in")+guestTableUrl(table)} size={124} level="H" includeMargin/><strong>{table.label||"Table "+table.code}</strong><small>TABLE {table.code} · {table.seats} seats</small></article>)}</div><div className="floor-qr-sheet-actions"><button onClick={()=>window.print()}>Print all QR cards</button><button onClick={()=>setShowQrSheet(false)}>Close</button></div></section></div>}
    {qrTable && restaurant?.slug && <div className="floor-qr-backdrop" onClick={()=>setQrTable(null)}><section className="floor-qr-modal" onClick={event=>event.stopPropagation()}><div className="floor-qr-brand">tapmenu<span>.</span></div><h2>{restaurant.name}</h2><p>{qrTable.label || "Table "+qrTable.code}</p><div className="floor-qr-art"><QRCodeSVG value={typeof window!=="undefined"?window.location.origin+guestTableUrl(qrTable):"https://tapmenu.in"+guestTableUrl(qrTable)} size={230} level="H" includeMargin /></div><strong>SCAN TO VIEW MENU & ORDER</strong><small>Table {qrTable.code} · {qrTable.seats} seats</small><div className="floor-qr-actions"><button onClick={()=>window.print()}>Print QR card</button><button onClick={()=>setQrTable(null)}>Close</button></div></section></div>}
  <PortalMobileNav />
  </main>;
}
