"use client";
import { FormEvent,useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight,CheckCircle2,LockKeyhole,Mail,Store,UtensilsCrossed } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
export default function SignupPage(){
 const router=useRouter();const [name,setName]=useState("");const [email,setEmail]=useState("");const [password,setPassword]=useState("");const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [sent,setSent]=useState(false);
 async function submit(e:FormEvent){e.preventDefault();setBusy(true);setError("");const supabase=getSupabaseBrowserClient();if(!supabase){setError("TapMenu is not configured. Please try again later.");setBusy(false);return;}
 const {data,error:signError}=await supabase.auth.signUp({email:email.trim(),password,options:{data:{display_name:name.trim()}}});setBusy(false);
 if(signError){setError(signError.message);return;}
 if(data.session){router.replace("/onboarding");return;}setSent(true);
 }
 return <main className="saas-page"><header className="saas-topbar"><Link href="/pricing" className="saas-brand" style={{textDecoration:"none",color:"white"}}><span className="saas-brand-mark"><UtensilsCrossed size={16}/></span>tapmenu<span className="period">.</span></Link><div className="saas-top-actions"><Link href="/login">Sign in</Link></div></header><div className="saas-auth-card"><div className="saas-eyebrow">START YOUR RESTAURANT WORKSPACE</div><h1>{sent?"Verify your email":"Create your TapMenu account"}</h1><p>{sent?"We have sent a confirmation link if email verification is enabled. Verify your address, then sign in to finish setting up your restaurant.":"Start with a 14-day trial. Set up your restaurant, menu, tables and team in one workspace."}</p>
 {error&&<div className="saas-alert error">{error}</div>}
 {sent?<div style={{padding:"18px 0",textAlign:"center"}}><CheckCircle2 size={34} color="#28714c"/><p>Check your inbox for the verification email.</p><Link className="saas-link" href="/login">Continue to sign in →</Link></div>:
 <form className="saas-form" onSubmit={submit}><label>Your name<input required minLength={2} maxLength={80} autoComplete="name" value={name} onChange={e=>setName(e.target.value)} placeholder="Your full name"/></label><label>Email address<input required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@restaurant.com"/></label><label>Password<input required type="password" minLength={8} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters"/></label><button className="saas-button" disabled={busy}>{busy?"Creating account…":"Create account"} <ArrowRight size={15}/></button><p className="saas-note">By creating an account, you agree to use the platform for a restaurant you are authorised to manage.</p></form>}
 </div></main>;
}
