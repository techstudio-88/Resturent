"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BellRing, Check, Clock3, LoaderCircle, RefreshCw, Utensils, XCircle, Receipt } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { PortalMobileNav } from "@/components/portal-navigation";
import type { Tables } from "@/types/database";

type Membership = { restaurant_id: string; name: string; role: string; status?: string };
type RequestRow = Tables<"assistance_requests">;
const openStatuses = ["open", "pending", "in_progress"];

export default function ServiceRequestsPage() {
  const router = useRouter();
  const [restaurant, setRestaurant] = useState<Membership | null>(null);
  const [rows, setRows] = useState<RequestRow[]>([]);
  const [filter, setFilter] = useState("open");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const notifiedRequestIds = useRef<Set<string>>(new Set());
  const canHandle = restaurant?.role === "waiter";

  const load = useCallback(async (silent = false) => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { router.replace("/login"); return; }
    if (!silent) setLoading(true);
    setError("");
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) { router.replace("/login"); return; }
    const { data: context, error: contextError } = await supabase.rpc("get_my_tapmenu_context");
    if (contextError) { setError(contextError.message); setLoading(false); return; }
    const ctx = (context ?? {}) as { disabled?: boolean; memberships?: Membership[]; is_platform_admin?: boolean };
    if (ctx.disabled) { setError("This account is disabled. Contact your administrator."); setLoading(false); return; }
    const member = ctx.memberships?.[0] ?? null;
    if (!member) { router.replace(ctx.is_platform_admin ? "/platform" : "/onboarding"); return; }
    if (member.status === "suspended") { router.replace("/billing?workspace=suspended"); return; }
    if (member.role !== "waiter") { router.replace(member.role === "kitchen" ? "/kitchen" : "/workspace"); return; }
    setRestaurant(member);
    const { data, error: queryError } = await supabase.from("assistance_requests")
      .select("id,restaurant_id,table_id,table_code,kind,message,status,created_at,resolved_at")
      .eq("restaurant_id", member.restaurant_id)
      .order("created_at", { ascending: false }).limit(100);
    if (queryError) { setError(queryError.message); setLoading(false); return; }
    setRows((data ?? []) as RequestRow[]);
    setLoading(false);
  }, [router]);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { router.replace("/login"); return; }
    void supabase.auth.getSession().then(({ data }) => {
      if (!data.session) router.replace("/login");
      else void load();
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) router.replace("/login");
    });
    return () => subscription.unsubscribe();
  }, [load, router]);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !restaurant?.restaurant_id) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = (payload?: {eventType?:string;new?:Record<string,unknown>}) => {
      if(payload?.eventType==="INSERT"&&payload.new?.id){
        const requestId=String(payload.new.id);
        if(!notifiedRequestIds.current.has(requestId)){
          notifiedRequestIds.current.add(requestId);
          try{
            const prefs=JSON.parse(localStorage.getItem("tapmenu:staff-notification-preferences")||'{"browser":true,"serviceRequests":true}');
            if(prefs.browser&&prefs.serviceRequests&&"Notification" in window&&Notification.permission==="granted"){
              new Notification("TapMenu table assistance",{body:"A guest has requested "+String(payload.new.kind??"assistance")+". Open Service Requests to respond.",tag:"tapmenu-request-"+requestId});
            }
          }catch{}
        }
      }
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { void load(true); }, 180);
    };
    const channel = supabase.channel("assistance-live-" + restaurant.restaurant_id)
      .on("postgres_changes", { event: "*", schema: "public", table: "assistance_requests", filter: "restaurant_id=eq." + restaurant.restaurant_id }, refresh)
      .subscribe();
    return () => { if (timer) clearTimeout(timer); void supabase.removeChannel(channel); };
  }, [restaurant?.restaurant_id, load]);

  const visible = useMemo(() => rows.filter(row => filter === "all" || (filter === "open" ? openStatuses.includes(row.status) : row.status === "resolved")), [rows, filter]);
  async function acknowledge(row: RequestRow) {\n    const supabase = getSupabaseBrowserClient();\n    if (!supabase || !canHandle) return;\n    setBusyId(row.id); setError(""); setNotice("");\n    const { error: updateError } = await supabase.rpc("staff_set_assistance_request_status", { p_request_id: row.id, p_status: "in_progress" });\n    setBusyId("");\n    if (updateError) { setError(updateError.message); return; }\n    setNotice("Request acknowledged. Please attend the table.");\n    await load(true);\n  }\n\n  async function resolve(row: RequestRow, resolved: boolean) {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !canHandle) return;
    setBusyId(row.id); setError(""); setNotice("");
    const { error: updateError } = await supabase.rpc("staff_resolve_assistance_request", { p_request_id: row.id, p_resolved: resolved });
    setBusyId("");
    if (updateError) { setError(updateError.message.includes("schema cache") ? "Request actions are not available yet. Apply migration 20261204250000_owner_service_request_inbox.sql and 20261204262000_repair_public_rpc_schema_cache.sql, then refresh." : updateError.message); return; }
    setNotice(resolved ? "Request marked as resolved." : "Request reopened.");
    await load(true);
  }

  return <main className="app-shell">
    <header className="service-requests-topbar"><div className="service-requests-heading"><span className="app-eyebrow">GUEST EXPERIENCE</span><h1>Service requests</h1><p>Live waiter calls and table assistance</p></div><button className="floor-toggle" type="button" onClick={() => void load()} disabled={loading} aria-label="Refresh service requests"><RefreshCw size={14} className={loading ? "service-refresh-spin" : ""}/> <span>Refresh</span></button></header>
    <section className="content-wrap service-requests-page">
      <div className="service-request-summary"><div><BellRing size={18}/><strong>{rows.filter(row => openStatuses.includes(row.status)).length}</strong><span>Open requests</span></div><div><Check size={18}/><strong>{rows.filter(row => row.status === "resolved").length}</strong><span>Resolved</span></div></div>
      <div className="service-request-toolbar"><div><h2>Table assistance inbox</h2><p>{restaurant?.name ?? "Workspace"} · Live updates</p></div><div className="service-request-filters"><button className={filter === "open" ? "active" : ""} onClick={() => setFilter("open")}>Open</button><button className={filter === "resolved" ? "active" : ""} onClick={() => setFilter("resolved")}>Resolved</button><button className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>All</button></div></div>
      {error && <div className="service-request-alert error">{error}</div>}{notice && <div className="service-request-alert">{notice}</div>}
      {loading ? <div className="service-request-empty"><LoaderCircle className="animate-spin"/> Loading requests…</div> : visible.length === 0 ? <div className="service-request-empty"><BellRing size={26}/><strong>No {filter === "all" ? "" : filter + " "}requests</strong><span>New table assistance calls will appear here.</span></div> : <div className="service-request-list">{visible.map(row => <article className="service-request-card" key={row.id}><div className="service-request-card-head"><span className="service-request-type"><Utensils size={14}/>{row.kind.replaceAll("_"," ")}</span><span className={"service-request-status " + (row.status === "resolved" ? "resolved" : "pending")}>{row.status}</span></div><h3>Table {row.table_code || "—"}</h3>{row.message && <p>{row.message}</p>}<div className="service-request-meta"><span><Clock3 size={13}/>{new Date(row.created_at).toLocaleString()}</span>{row.resolved_at && <span>Resolved {new Date(row.resolved_at).toLocaleString()}</span>}</div>{canHandle && <div className="service-request-actions">{["waiter","water"].includes(row.kind) && row.table_code && <button type="button" onClick={()=>router.push("/tables?table="+encodeURIComponent(row.table_code))}><Receipt size={14}/> Open table bill</button>}{row.status === "resolved" ? <button disabled={busyId === row.id} onClick={() => void resolve(row,false)}><XCircle size={14}/> Reopen</button> : <>{row.status !== "in_progress" && <button disabled={busyId === row.id} onClick={() => void acknowledge(row)}>{busyId === row.id ? <LoaderCircle size={14}/> : <Check size={14}/>} Acknowledge</button>}<button disabled={busyId === row.id} onClick={() => void resolve(row,true)}>{busyId === row.id ? <LoaderCircle size={14}/> : <Check size={14}/>} Mark resolved</button></>}</div>}</article>)}</div>}
    </section><PortalMobileNav/>
  </main>;
}
