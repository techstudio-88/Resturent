"use client";

import "./waiter.css";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { PortalMobileNav } from "@/components/portal-navigation";
import { Activity, ArrowUpRight, BellRing, CheckCircle2, Clock3, ClipboardList, RefreshCw, Utensils, Armchair, PlusCircle, Droplets } from "lucide-react";

type Membership = { restaurant_id: string; name: string; role: string; status?: string };
type Order = { id: string; order_no: number; status: string; table_code: string | null; created_at: string; total_paise: number; payment_status: string; confirmation_expires_at?: string | null };
type RequestRow = { id: string; table_code: string | null; kind: string; message: string | null; status: string; created_at: string };

const money = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format((paise || 0) / 100);
const timeAgo = (value: string) => { const mins = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000)); return mins < 1 ? "Just now" : mins < 60 ? mins + " min ago" : Math.floor(mins / 60) + " hr ago"; };\nconst waiterRpc = (client: NonNullable<ReturnType<typeof getSupabaseBrowserClient>>, name: string, args?: Record<string, unknown>) => (client.rpc as unknown as (rpcName: string, rpcArgs?: Record<string, unknown>) => Promise<{data: unknown; error: {message: string} | null}>)(name,args);

export default function WaiterPage() {
  const router = useRouter();
  const [restaurant, setRestaurant] = useState<Membership | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [tableCount, setTableCount] = useState(0);
  const [busyTables, setBusyTables] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [clockNow, setClockNow] = useState(Date.now());
  const [confirmationBusy, setConfirmationBusy] = useState("");
  const [confirmationNotice, setConfirmationNotice] = useState("");

  const load = useCallback(async (silent = false) => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { router.replace("/login"); return; }
    if (!silent) setLoading(true);
    setError("");
    const { data: context, error: contextError } = await supabase.rpc("get_my_tapmenu_context");
    if (contextError) { setError(contextError.message); setLoading(false); return; }
    const ctx = (context ?? {}) as { disabled?: boolean; memberships?: Membership[] };
    const member = ctx.memberships?.[0];
    if (ctx.disabled || !member) { router.replace("/login"); return; }
    if (member.role !== "waiter") { router.replace(member.role === "kitchen" ? "/kitchen" : "/workspace"); return; }
    if (member.status === "suspended") { router.replace("/billing?workspace=suspended"); return; }
    setRestaurant(member);
    await waiterRpc(supabase,"staff_expire_pending_guest_orders");
    const [orderResult, requestResult, tableResult] = await Promise.all([
      supabase.from("orders").select("id,order_no,status,table_code,created_at,total_paise,payment_status,confirmation_expires_at").eq("restaurant_id", member.restaurant_id).not("status", "in", "(completed,cancelled,rejected,expired)").order("created_at", { ascending: false }).limit(80),
      supabase.from("assistance_requests").select("id,table_code,kind,message,status,created_at").eq("restaurant_id", member.restaurant_id).in("status", ["open","pending","in_progress"]).order("created_at", { ascending: false }).limit(40),
      supabase.from("tables").select("id,active").eq("restaurant_id", member.restaurant_id).eq("active", true),
    ]);
    if (orderResult.error || requestResult.error || tableResult.error) setError(orderResult.error?.message || requestResult.error?.message || tableResult.error?.message || "Unable to load waiter workspace.");
    const orderRows = (orderResult.data ?? []) as Order[];
    setOrders(orderRows);
    setRequests((requestResult.data ?? []) as RequestRow[]);
    const tableRows = tableResult.data ?? [];
    setTableCount(tableRows.length);
    const occupied = new Set(orderRows.map(order => order.table_code).filter(Boolean));
    setBusyTables(occupied.size);
    setUpdatedAt(new Date());
    setLoading(false);
  }, [router]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    const restaurantId = restaurant?.restaurant_id;
    if (!supabase || !restaurantId) return;
    const channel = supabase.channel("waiter-workspace-" + restaurantId)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: "restaurant_id=eq." + restaurantId }, () => void load(true))
      .on("postgres_changes", { event: "*", schema: "public", table: "assistance_requests", filter: "restaurant_id=eq." + restaurantId }, () => void load(true))
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [restaurant?.restaurant_id, load]);

  const ready = useMemo(() => orders.filter(order => ["ready","served"].includes(order.status)).length, [orders]);
  const active = orders.length;
  const openRequests = requests.length;
  const pendingConfirmations = orders.filter(order => order.status === "pending_confirmation");

  async function handleOrderConfirmation(orderId: string, accept: boolean) {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setConfirmationBusy(orderId); setConfirmationNotice(""); setError("");
    const { data, error: actionError } = await waiterRpc(supabase,"staff_confirm_guest_order", { p_order_id: orderId, p_accept: accept, p_reason: accept ? null : "Waiter could not verify this order at the table" });
    if (actionError) setError(actionError.message);
    else {
      const result = data as { status?: string } | null;
      setConfirmationNotice(result?.status === "expired" ? "The confirmation window expired. This request was not sent to Kitchen." : accept ? "Order verified and accepted. Kitchen has received the KOT." : "Order request rejected. It was not sent to Kitchen.");
      await load(true);
    }
    setConfirmationBusy("");
  }

  useEffect(() => { const timer = window.setInterval(() => setClockNow(Date.now()), 1000); return () => window.clearInterval(timer); }, []);
  useEffect(() => { const timer = window.setInterval(() => { void load(true); }, 15000); return () => window.clearInterval(timer); }, [load]);

  return <main className="app-shell waiter-workspace">
    <PortalMobileNav />
    <section className="waiter-main">
      <header className="waiter-topbar">
        <div><span className="waiter-eyebrow">SERVICE WORKSPACE</span><h1>Good service starts here.</h1><p>{restaurant?.name || "Your restaurant"} · Waiter dashboard</p></div>
        <button className="waiter-refresh" onClick={() => void load()} disabled={loading}><RefreshCw size={15} className={loading ? "waiter-spin" : ""}/> Refresh</button>
      </header>
      {error && <div className="waiter-error">{error}</div>}
      <section className="waiter-welcome"><div><span>YOUR FLOOR, AT A GLANCE</span><h2>Let&apos;s keep every table happy.</h2><p>Track orders, respond to guest calls and stay ahead of service.</p></div><div className="waiter-welcome-mark"><Utensils size={28}/></div></section>
      <section className="waiter-metrics">
        <article><span className="waiter-metric-icon wine"><ClipboardList size={18}/></span><strong>{loading ? "—" : active}</strong><small>Active orders</small><Link href="/orders">View orders <ArrowUpRight size={13}/></Link></article>
        <article><span className="waiter-metric-icon green"><CheckCircle2 size={18}/></span><strong>{loading ? "—" : ready}</strong><small>Ready to serve</small><Link href="/orders">Serve now <ArrowUpRight size={13}/></Link></article>
        <article><span className="waiter-metric-icon gold"><Armchair size={18}/></span><strong>{loading ? "—" : busyTables + " / " + tableCount}</strong><small>Occupied tables</small><Link href="/tables">Open floor <ArrowUpRight size={13}/></Link></article>
        <article><span className="waiter-metric-icon rose"><BellRing size={18}/></span><strong>{loading ? "—" : openRequests}</strong><small>Guest requests</small><Link href="/service-requests">Respond <ArrowUpRight size={13}/></Link></article>
      </section>
      {pendingConfirmations.length > 0 && <section className="waiter-panel waiter-confirmation-panel"><div className="waiter-panel-head"><div><span>VERIFY AT THE TABLE</span><h2>Pending order confirmations <b>{pendingConfirmations.length}</b></h2></div><span className="waiter-confirmation-live">120-second window</span></div><p className="waiter-confirmation-help">Please visit the table and confirm the guest really placed this order. Only after confirmation will its KOT appear in Kitchen.</p><div className="waiter-confirmation-list">{pendingConfirmations.map(order => { const expiresAt = order.confirmation_expires_at ? Date.parse(order.confirmation_expires_at) : Date.parse(order.created_at) + 120000; const seconds = Math.max(0, Math.ceil((expiresAt - clockNow) / 1000)); return <article className="waiter-confirmation-card" key={order.id}><div className="waiter-confirmation-order"><strong>Order #{order.order_no}</strong><span>{order.table_code ? "Table " + order.table_code : "Takeaway"}</span><small><Clock3 size={12}/> {seconds > 0 ? "Expires in " + Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2,"0") : "Time elapsed — refreshing status"}</small></div><div className="waiter-confirmation-actions"><button type="button" disabled={confirmationBusy === order.id || seconds <= 0} onClick={() => void handleOrderConfirmation(order.id, false)} className="waiter-confirm-reject">Reject</button><button type="button" disabled={confirmationBusy === order.id || seconds <= 0} onClick={() => void handleOrderConfirmation(order.id, true)} className="waiter-confirm-accept">{confirmationBusy === order.id ? "Saving…" : "Verify & accept"}</button></div></article>; })}</div></section>}
      {confirmationNotice && <div className="waiter-confirmation-notice" role="status">{confirmationNotice}</div>}
      <section className="waiter-content-grid">
        <article className="waiter-panel waiter-orders-panel">
          <div className="waiter-panel-head"><div><span>LIVE SERVICE</span><h2>Recent active orders</h2></div><Link href="/orders">All orders <ArrowUpRight size={14}/></Link></div>
          {loading ? <div className="waiter-empty">Loading live orders…</div> : orders.length === 0 ? <div className="waiter-empty"><ClipboardList size={24}/><strong>All clear for now</strong><span>New guest orders will appear here.</span></div> : <div className="waiter-order-list">{orders.slice(0,7).map(order => <div className="waiter-order-row" key={order.id}><div className="waiter-order-symbol"><ClipboardList size={16}/></div><div className="waiter-order-info"><strong>Order #{order.order_no} <span>{order.table_code ? "Table " + order.table_code : "Takeaway"}</span></strong><small><Clock3 size={12}/> {timeAgo(order.created_at)} · {order.status.replaceAll("_"," ")}</small></div><div className="waiter-order-total"><strong>{money(order.total_paise)}</strong><span className={"waiter-status " + (order.status === "ready" ? "ready" : "normal")}>{order.status}</span></div></div>)}</div>}
        </article>
        <article className="waiter-panel">
          <div className="waiter-panel-head"><div><span>GUEST EXPERIENCE</span><h2>Needs attention</h2></div><Link href="/service-requests">Inbox <ArrowUpRight size={14}/></Link></div>
          {loading ? <div className="waiter-empty">Checking requests…</div> : requests.length === 0 ? <div className="waiter-empty"><CheckCircle2 size={24}/><strong>No pending calls</strong><span>You&apos;re all caught up.</span></div> : <div className="waiter-request-list">{requests.slice(0,5).map(row => <Link href="/service-requests" className="waiter-request-row" key={row.id}><span className="waiter-request-dot"/><div><strong>Table {row.table_code || "—"} · {row.kind.replaceAll("_"," ")}</strong><small>{row.message || "Guest needs assistance"} · {timeAgo(row.created_at)}</small></div><ArrowUpRight size={15}/></Link>)}</div>}
        </article>
      </section>
      <section className="waiter-quick-actions"><div><span>QUICK ACCESS</span><h2>What do you need to do?</h2></div><div className="waiter-action-grid"><Link href="/waiter/new-order"><PlusCircle size={19}/><strong>Take new order</strong><small>Choose table and add guest dishes</small><ArrowUpRight size={15}/></Link><Link href="/waiter/water"><Droplets size={19}/><strong>Water service</strong><small>Log and add table water service</small><ArrowUpRight size={15}/></Link><Link href="/orders"><ClipboardList size={19}/><strong>Manage orders</strong><small>Track and update service stages</small><ArrowUpRight size={15}/></Link><Link href="/tables"><Armchair size={19}/><strong>Open floor plan</strong><small>Check tables and table bills</small><ArrowUpRight size={15}/></Link><Link href="/service-requests"><BellRing size={19}/><strong>Guest requests</strong><small>Handle calls and mark resolved</small><ArrowUpRight size={15}/></Link><Link href="/waiter/activity"><Activity size={19}/><strong>Shift activity</strong><small>Review today&apos;s service summary</small><ArrowUpRight size={15}/></Link></div></section>
      <footer className="waiter-footer"><span><span className="waiter-live-dot"/> Live workspace</span><span>{updatedAt ? "Updated " + updatedAt.toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"}) : "Connecting…"}</span></footer>
    </section>
  </main>;
}
