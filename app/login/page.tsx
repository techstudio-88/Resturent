"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, UtensilsCrossed } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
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
      setError("Supabase connection is missing. Check NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in this deployment, then redeploy.");
      return;
    }
    setLoading(true);
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setLoading(false);
    if (signInError) {
      setError(signInError.message);
      return;
    }
    const { data: context, error: contextError } = await supabase.rpc("get_my_tapmenu_context");
    if (contextError) { setError(contextError.message); return; }
    const ctx = (context ?? {}) as { is_platform_admin?: boolean; memberships?: { status?: string }[] };
    const requestedNext = new URLSearchParams(window.location.search).get("next");
    const safeNext = requestedNext && requestedNext.startsWith("/") && !requestedNext.startsWith("//") ? requestedNext : null;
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
          <p className="auth-subtitle">Enter your account details to continue to TapMenu.</p>
          <form className="auth-form" onSubmit={handleSubmit}>
            <label htmlFor="email">Email address</label>
            <div className="auth-input-wrap"><Mail size={17} /><input id="email" type="email" autoComplete="email" placeholder="you@restaurant.com" value={email} onChange={e => setEmail(e.target.value)} required /></div>
            <div className="auth-label-row"><label htmlFor="password">Password</label></div>
            <div className="auth-input-wrap"><LockKeyhole size={17} /><input id="password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Enter your password" value={password} onChange={e => setPassword(e.target.value)} required minLength={6} /><button className="auth-eye" type="button" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div>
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
