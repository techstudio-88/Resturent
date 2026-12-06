"use client";

import { useCallback, useEffect, useState } from "react";
import { BellRing, Check, LoaderCircle, Smartphone, X } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const VAPID_PUBLIC_KEY = "BJHqY6TvyFv37f6gxd0Wvi0LE40YtabphAVHCYE3tOP4_d2fACO612P-4C1bSVKyl-05UH2OqnG-9lA2-sCNqQg";
const STAFF_NOTIFICATION_ROLES = new Set(["owner", "manager", "waiter", "kitchen", "cashier"]);

function applicationServerKey(value: string): ArrayBuffer {
  const padding = "=".repeat((4 - value.length % 4) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes.buffer as ArrayBuffer;
}

export function PushNotificationSetup() {
  const [active, setActive] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [dismissed, setDismissed] = useState(false);
  const supabase = getSupabaseBrowserClient();

  const saveSubscription = useCallback(async (restaurantId: string, userId: string, subscription: PushSubscription) => {
    if (!supabase) throw new Error("Sign in to enable notifications.");
    const json = subscription.toJSON();
    const keys = json.keys;
    if (!json.endpoint || !keys?.p256dh || !keys.auth) throw new Error("This device did not return a valid push subscription.");
    const pushTable = supabase as unknown as { from: (table: string) => { upsert: (values: Record<string, unknown>, options: { onConflict: string }) => Promise<{ error: { message: string } | null }> } };
    const { error } = await pushTable.from("push_subscriptions").upsert({
      restaurant_id: restaurantId,
      user_id: userId,
      endpoint: json.endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
      user_agent: navigator.userAgent.slice(0, 400),
      updated_at: new Date().toISOString(),
    }, { onConflict: "endpoint" });
    if (error) throw new Error(error.message);
  }, [supabase]);

  const syncExistingPermission = useCallback(async () => {
    if (!supabase || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setActive(false); setEnabled(false); setDismissed(false); return; }
    try { setDismissed(window.localStorage.getItem(`tapmenu-push-prompt-dismissed:${user.id}`) === "1"); } catch { setDismissed(false); }
    const { data: member } = await supabase.from("restaurant_members")
      .select("restaurant_id,role")
      .eq("user_id", user.id)
      .eq("is_active", true)
      .limit(1)
      .maybeSingle();
    if (!member || !STAFF_NOTIFICATION_ROLES.has(member.role)) {
      setActive(false);
      setEnabled(false);
      return;
    }
    setActive(true);
    if (Notification.permission !== "granted") return;
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) return;
    await saveSubscription(member.restaurant_id, user.id, subscription);
    setEnabled(true);
  }, [saveSubscription, supabase]);

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    void syncExistingPermission().catch(() => undefined);
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!alive) return;
      if (!session) { setActive(false); setEnabled(false); setMessage(""); setDismissed(false); }
      else void syncExistingPermission().catch(() => undefined);
    });
    return () => {
      alive = false;
      authListener.subscription.unsubscribe();
    };
  }, [supabase, syncExistingPermission]);

  const enable = async () => {
    if (!supabase || busy) return;
    setBusy(true);
    setMessage("");
    try {
      if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
        throw new Error("Push notifications are not supported by this browser.");
      }
      const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
      if (isIos && !standalone) throw new Error("पहले Share → Add to Home Screen से TapMenu install करें, फिर app खोलकर notifications enable करें।");
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Sign in to enable notifications.");
      const { data: member, error: memberError } = await supabase.from("restaurant_members")
        .select("restaurant_id,role")
        .eq("user_id", user.id)
        .eq("is_active", true)
        .limit(1)
        .maybeSingle();
      if (memberError || !member) throw new Error("Your active restaurant workspace could not be found.");
      if (!STAFF_NOTIFICATION_ROLES.has(member.role)) throw new Error("Push notifications are available only to restaurant staff accounts.");
      const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
      if (permission !== "granted") throw new Error(permission === "denied" ? "Notifications are blocked in device settings. Allow them for TapMenu, then try again." : "Notification permission was not granted.");
      const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription() || await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey(VAPID_PUBLIC_KEY),
      });
      await saveSubscription(member.restaurant_id, user.id, subscription);
      setEnabled(true);
      setMessage("This device is ready for TapMenu alerts.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not enable notifications on this device.");
    } finally {
      setBusy(false);
    }
  };

  if (!active || enabled || dismissed) return null;
  const dismiss = () => {
    setDismissed(true);
    void supabase?.auth.getUser().then(({ data }) => {
      if (data.user) { try { window.localStorage.setItem(`tapmenu-push-prompt-dismissed:${data.user.id}`, "1"); } catch { /* Storage may be unavailable. */ } }
    });
  };
  return <aside className="tm-push-setup" aria-live="polite">
    <span className="tm-push-setup-icon">{enabled ? <Check size={17}/> : <BellRing size={17}/>}</span>
    <span className="tm-push-setup-copy">
      <strong>{enabled ? "Device notifications enabled" : "Get restaurant alerts"}</strong>
      <small>{message || (enabled ? "New orders, kitchen progress, payments and service requests can reach this device." : "Choose Enable to receive role-specific restaurant alerts, even when TapMenu is closed.")}</small>
    </span>
    <button type="button" onClick={() => void enable()} disabled={busy}>{busy ? <LoaderCircle size={14} className="tm-spin"/> : <Smartphone size={14}/>} Enable</button>
    <button type="button" onClick={dismiss} aria-label="Dismiss notification setup" title="Not now" style={{border:0,background:"transparent",color:"#765e61",padding:7,cursor:"pointer"}}><X size={17}/></button>
  </aside>;
}
