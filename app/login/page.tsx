"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, UtensilsCrossed } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [staffMode, setStaffMode] = useState(false);
  const [restaurantName, setRestaurantName] = useState("");
  const [staffId, setStaffId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [welcome, setWelcome] = useState(false);
  const [nextPath,setNextPath]=useState("");
  useEffect(()=>{const value=new URLSearchParams(window.location.search).get("next");if(value&&value.startsWith("/")&&!value.startsWith("//"))setNextPath(value);},[]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setError("Supabase connection is missing. Please try again later.");
      return;
    }
    if (staffMode && (!restaurantName.trim() || !/^[a-z0-9][a-z0-9._-]{2,29}$/i.test(staffId.trim()))) {
      setError("Enter your restaurant name and valid Staff ID.");
      return;
    }
    setLoading(true);
    const loginEmail = staffMode ? staffId.trim().toLowerCase() + "@accounts.tapmenu.invalid" : email.trim();
    const { error: signInError } = await supabase.auth.signInWithPassword({ email: loginEmail, password });
    if (signInError) {
      setLoading(false);
      setError(staffMode ? "Staff ID or password is incorrect." : signInError.message);
      return;
    }
    const { data: context, error: contextError } = await supabase.rpc("get_my_tapmenu_context");
    if (contextError) {
      await supabase.auth.signOut();
      setLoading(false);
      setError(contextError.message);
      return;
    }
    const ctx = (context ?? {}) as { is_platform_admin?: boolean; memberships?: { name?: string; status?: string; role?: string }[] };
    const requestedNext = new URLSearchParams(window.location.search).get("next");
    const safeNext = requestedNext && requestedNext.startsWith("/") && !requestedNext.startsWith("//") ? requestedNext : null;
    if (staffMode) {
      const wanted = restaurantName.trim().toLocaleLowerCase();
      const membership = ctx.memberships?.find(item => (item.name ?? "").trim().toLocaleLowerCase() === wanted);
      if (!membership) {
        await supabase.auth.signOut();
        setLoading(false);
        setError("This Staff ID does not belong to that restaurant. Check the restaurant name and try again.");
        return;
      }
      setLoading(false);
      const staffDestination: Record<string,string> = {
        kitchen: "/kitchen",
        waiter: "/service-requests",
        cashier: "/orders",
        manager: "/workspace",
      };
      const destination = membership.status === "suspended"
        ? "/billing?workspace=suspended"
        : staffDestination[membership.role ?? ""] ?? "/login";
      if (destination === "/login") {
        await supabase.auth.signOut();
        setError("This account does not have a supported staff role. Contact the restaurant owner.");
        return;
      }
      router.replace(destination);
      router.refresh();
      return;
    }
    setLoading(false);
    const destination = safeNext ?? (ctx.is_platform_admin ? "/platform" : ctx.memberships?.length ? (ctx.memberships[0].status === "suspended" ? "/billing?workspace=suspended" : "/workspace") : "/onboarding");
    router.replace(destination);
    router.refresh();
  }

  return (
    <main className="auth-shell">
      <div className="auth-art">
        <div className="auth-art-glow auth-art-glow-one" />
        <div className="auth-art-glow auth-art-glow-two" />
        <div className="auth-brand"><span className="auth-brand-mark"><UtensilsCrossed size={19} /></span><span>tapmenu<span className="brand-period">.</span></span></div>
        <div className="auth-art-copy">
          <span className="auth-overline"><i /> RESTAURANT OPERATING SYSTEM</span>
          <h1>Every service,<br />beautifully <em>in sync.</em></h1>
          <p>One calm workspace for your menu, team, tables and every order that makes your restaurant move.</p>
        </div>
        <div className="auth-art-footer"><span>BUILT FOR HOSPITALITY</span><span>01 — 04</span></div>
      </div>
      <section className="auth-panel">
        <div className="auth-mobile-brand"><span className="auth-brand-mark"><UtensilsCrossed size={18} /></span> tapmenu<span className="brand-period">.</span></div>
        <div className="auth-form-wrap">
          <div className="auth-welcome">WELCOME BACK</div>{welcome&&<div className="saas-alert success" role="status">🎉 Welcome back! You are signed in successfully.</div>}
          <h2>Sign in to your workspace</h2>
          <p className="auth-subtitle">Choose how you access TapMenu.</p>
          <div className="auth-mode-switch" role="tablist" aria-label="Sign in type"><button type="button" role="tab" aria-selected={!staffMode} className={!staffMode?"active":""} onClick={()=>{setStaffMode(false);setError("");}}>Owner sign in</button><button type="button" role="tab" aria-selected={staffMode} className={staffMode?"active":""} onClick={()=>{setStaffMode(true);setError("");}}>For staff</button></div>
          <form className="auth-form" onSubmit={handleSubmit}>
            {staffMode ? <>
              <label htmlFor="restaurantName">Restaurant name</label>
              <div className="auth-input-wrap"><UtensilsCrossed size={17}/><input id="restaurantName" autoComplete="organization" placeholder="Enter your restaurant name" value={restaurantName} onChange={e=>setRestaurantName(e.target.value)} required/></div>
              <label htmlFor="staffId">Staff ID</label>
              <div className="auth-input-wrap"><Mail size={17}/><input id="staffId" autoCapitalize="none" autoCorrect="off" placeholder="e.g. staff-k7p2" value={staffId} onChange={e=>setStaffId(e.target.value)} required/></div>
            </> : <>
              <label htmlFor="email">Email address</label>
            <div className="auth-input-wrap"><Mail size={17} /><input id="email" type="email" autoComplete="email" placeholder="you@restaurant.com" value={email} onChange={e => setEmail(e.target.value)} required /></div>
            </>}
            <div className="auth-label-row"><label htmlFor="password">Password</label></div>
            <div className="auth-input-wrap"><LockKeyhole size={17} /><input id="password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder={staffMode ? "Enter your staff password" : "Enter your password"} value={password} onChange={e => setPassword(e.target.value)} required minLength={staffMode ? 10 : 6} /><button className="auth-eye" type="button" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div>
            {error && <div className="auth-error" role="alert">{error}</div>}
            <button className="auth-submit" type="submit" disabled={loading}>{loading ? "Signing in…" : "Continue to workspace"} <ArrowRight size={17} /></button>
          </form>
          <div className="auth-security"><LockKeyhole size={14} /><span>Your session is protected with Supabase authentication.</span></div><div style={{display:"flex",justifyContent:"space-between",gap:12,marginTop:18,fontSize:11}}><a href={nextPath?"/signup?next="+encodeURIComponent(nextPath):"/signup"} style={{color:"#a62d49",fontWeight:800,textDecoration:"none"}}>Create restaurant account</a><a href="/pricing" style={{color:"#8b7b81",fontWeight:700,textDecoration:"none"}}>View plans</a></div>
        </div>
        <div className="auth-bottom"><span>© 2026 TapMenu</span><span>Restaurant OS · India</span></div>
      </section>
    </main>
  );
}
