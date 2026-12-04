"use client";
import { useCallback,useEffect,useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft,Check,LoaderCircle,RefreshCw,ShieldCheck,UserCog,Users } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
type Member={id:string;user_id:string;email:string;display_name:string;role:"owner"|"manager"|"kitchen"|"waiter"|"cashier";is_active:boolean;created_at:string};
type Workspace={restaurant_id:string;name:string;role:string};
const roles:Member["role"][]=["manager","kitchen","waiter","cashier"];
const roleLabel:Record<Member["role"],string>={owner:"Owner",manager:"Manager",kitchen:"Kitchen",waiter:"Waiter",cashier:"Cashier"};
export default function TeamPage(){
 const router=useRouter();const [workspace,setWorkspace]=useState<Workspace|null>(null);const [members,setMembers]=useState<Member[]>([]);
 const [loading,setLoading]=useState(true);const [saving,setSaving]=useState("");const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const canManage=workspace?.role==="owner";
 const load=useCallback(async()=>{const s=getSupabaseBrowserClient();if(!s){router.replace("/login");return;}setLoading(true);setError("");const {data:ctx,error:e}=await s.rpc("get_my_tapmenu_context");if(e){setError(e.message);setLoading(false);return;}const c=(ctx??{}) as {memberships?:Workspace[];is_platform_admin?:boolean};if(c.is_platform_admin&&!c.memberships?.length){router.replace("/platform");return;}const m=c.memberships?.[0];if(!m){router.replace("/billing");return;}setWorkspace(m);if(!["owner","manager"].includes(m.role)){setError("Only owners and managers can view team access.");setLoading(false);return;}const {data,error:te}=await s.rpc("get_restaurant_team",{p_restaurant_id:m.restaurant_id});if(te){setError(te.message);setLoading(false);return;}setMembers((Array.isArray(data)?data:[]) as Member[]);setLoading(false);},[router]);
 useEffect(()=>{void load();},[load]);
 async function update(member:Member,patch:Partial<Pick<Member,"role"|"is_active">>){
  const s=getSupabaseBrowserClient();if(!s||!workspace||!canManage||member.role==="owner"||saving)return;
  if(patch.role&& !roles.includes(patch.role)){setError("Choose a supported staff role.");return;}
  if(patch.is_active===false&&!window.confirm("Deactivate "+(member.display_name||"this staff member")+"? They will lose access to this restaurant workspace."))return;
  setSaving(member.id);setError("");setNotice("");
  const {data,error:e}=await s.from("restaurant_members").update(patch).eq("id",member.id).eq("restaurant_id",workspace.restaurant_id).select("id,role,is_active").maybeSingle();
  setSaving("");
  if(e){setError(e.message);return;}
  if(!data){setError("No membership was changed. Your account may not have permission to update this staff member.");return;}
  setMembers(old=>old.map(x=>x.id===member.id?{...x,role:data.role as Member["role"],is_active:data.is_active}:x));
  setNotice((member.display_name||"Team member")+" updated.");
}
 const active=members.filter(m=>m.is_active);const inactive=members.filter(m=>!m.is_active);
 if(loading)return <main className="auth-loading"><div className="auth-loading-mark">t.</div><span>Loading team access…</span></main>;
 return <main className="saas-page"><header className="saas-topbar"><button onClick={()=>router.push("/")} style={{border:0,background:"transparent",color:"#f4e8ec",display:"flex",alignItems:"center",gap:8}}><ArrowLeft size={15}/> Workspace</button><div className="saas-brand">tapmenu<span className="period">.</span></div><Users size={17}/></header><div className="saas-wrap"><div className="saas-eyebrow">WORKSPACE / PEOPLE & PERMISSIONS</div><h1 className="saas-title">Team <span style={{color:"#a62d49"}}>access.</span></h1><p className="saas-subtitle">Manage staff roles and workspace access for {workspace?.name}.</p>{error&&<div className="saas-alert error">{error}</div>}{notice&&<div className="saas-alert success"><Check size={13} style={{verticalAlign:"-2px",marginRight:6}}/>{notice}</div>}
 <div className="platform-kpis"><article className="platform-kpi"><span>ACTIVE MEMBERS</span><strong>{active.length}</strong><small>Can access this workspace</small></article><article className="platform-kpi"><span>MANAGERS & OWNER</span><strong>{active.filter(m=>["owner","manager"].includes(m.role)).length}</strong><small>Management access</small></article><article className="platform-kpi"><span>INACTIVE MEMBERS</span><strong>{inactive.length}</strong><small>Access disabled</small></article></div>
 <section className="platform-panel" style={{marginTop:16}}><div className="platform-panel-head"><div><h2><ShieldCheck size={16} style={{verticalAlign:"-3px",marginRight:7}}/>Workspace members</h2><p>Only the owner can change roles or deactivate staff</p></div><button className="saas-button secondary" onClick={()=>void load()}><RefreshCw size={13}/> Refresh</button></div>
 {members.length? <div className="team-member-list">{members.map(member=><article className={"team-member "+(!member.is_active?"inactive":"")} key={member.id}><div className="team-avatar">{(member.display_name||member.email||"U").slice(0,1).toUpperCase()}</div><div className="team-member-info"><strong>{member.display_name||"Team member"}</strong><span>{member.email||member.user_id}</span><small>Joined {new Date(member.created_at).toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric"})}</small></div><div className="team-member-actions"><span className={"team-role "+member.role}>{roleLabel[member.role]}</span>{member.role!=="owner"&&canManage&&<><select aria-label={"Role for "+member.display_name} disabled={saving===member.id} value={member.role} onChange={e=>void update(member,{role:e.target.value as Member["role"]})}>{roles.map(role=><option key={role} value={role}>{roleLabel[role]}</option>)}</select><button className="team-access-toggle" disabled={saving===member.id} onClick={()=>void update(member,{is_active:!member.is_active})}>{saving===member.id?<LoaderCircle size={13}/>:member.is_active?"Deactivate":"Reactivate"}</button></>}</div></article>)}</div>:<div className="analytics-empty">No team members were found.</div>}</section>
 <section className="platform-panel team-permissions"><div className="platform-panel-head"><div><h2><UserCog size={16} style={{verticalAlign:"-3px",marginRight:7}}/>Role permissions</h2><p>Access levels currently supported by TapMenu</p></div></div><div className="team-role-grid">{[{role:"Owner",desc:"Full workspace control, billing and staff access."},{role:"Manager",desc:"Daily operations and team visibility."},{role:"Kitchen",desc:"Kitchen display and preparation workflow."},{role:"Waiter",desc:"Floor service and order workflow."},{role:"Cashier",desc:"Orders and payment collection workflow."}].map(x=><div key={x.role}><strong>{x.role}</strong><span>{x.desc}</span></div>)}</div></section>
 <p className="analytics-foot">Staff invitations by email are not enabled yet. This page manages members who have already joined the restaurant workspace.</p></div></main>;
}
