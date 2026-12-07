/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck -- Supabase Edge Function runs in the Deno runtime, not the Next.js TypeScript runtime.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fingerprintPattern = /^[a-f0-9]{64}$/i;
const allowedSource = (value: string, label: string) => {
  const source = (value + " " + label).toLowerCase();
  return [
    "com.phonepe.app",
    "com.google.android.apps.nbu.paisa.user",
    "net.one97.paytm",
    "com.google.android.apps.messaging",
    "com.samsung.android.messaging",
    "com.android.mms",
  ].includes(source) || /(bank|sbi|hdfc|icici|axis|kotak|baroda|bob|pnb|canara|unionbank|idfc|indus|federal|yesbank|rbl|idbi|indianbank|mahabank|uco|hsbc|scb|dbs|phonepe|paytm|paisa|messag|sms|mms|upi|bhim|payzapp|imobile|jupiter|cred|amazon pay|fi money|yono)/i.test(source);
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const authorization = req.headers.get("Authorization") ?? "";
  if (!url || !anon || !authorization.startsWith("Bearer ")) {
    return json({ error: "Sign in with a TapMenu Owner account." }, 401);
  }

  const user = createClient(url, anon, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await user.auth.getUser();
  if (authError || !authData.user || !authData.user.email_confirmed_at) {
    return json({ error: "A verified TapMenu sign-in is required." }, 401);
  }

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Invalid request body." }, 400); }

  const restaurantId = String(body.restaurantId ?? "");
  const planId = String(body.planId ?? "");
  const sourcePackage = String(body.sourcePackage ?? "").slice(0, 180);
  const sourceLabel = String(body.sourceLabel ?? "").slice(0, 100);
  const fingerprint = String(body.eventFingerprint ?? "");
  const amountPaise = Number(body.amountPaise);
  const notificationAt = Number(body.notificationAt);

  if (!uuid.test(restaurantId) || !uuid.test(planId) || !fingerprintPattern.test(fingerprint)
    || !Number.isSafeInteger(amountPaise) || amountPaise <= 0
    || !Number.isSafeInteger(notificationAt) || !allowedSource(sourcePackage, sourceLabel)) {
    return json({ error: "The payment alert details are invalid or unsupported." }, 400);
  }

  const now = Date.now();
  if (notificationAt > now + 60_000 || notificationAt < now - 30 * 60_000) {
    return json({ error: "This notification is too old or has an invalid device timestamp. Refresh the app and try again." }, 400);
  }

  const { data: context, error: contextError } = await user.rpc("get_my_billing_context");
  if (contextError || !context || context.disabled || context.is_platform_admin) {
    return json({ error: "An active Owner workspace is required." }, 403);
  }
  const memberships = context.memberships ?? [];
  const owners = memberships.filter((membership: Record<string, unknown>) =>
    membership.role === "owner" && membership.status === "active"
  );
  // The existing submission RPC selects the first owner/manager membership; require one total membership to prevent cross-tenant misrouting.
  if (memberships.length !== 1 || owners.length !== 1 || owners[0].restaurant_id !== restaurantId) {
    return json({ error: "The signed-in account must own exactly this active restaurant workspace." }, 403);
  }

  const { data: plan, error: planError } = await user
    .from("subscription_plans")
    .select("id,price_paise,billing_interval,is_active")
    .eq("id", planId)
    .eq("is_active", true)
    .maybeSingle();
  if (planError || !plan || !["monthly", "yearly"].includes(plan.billing_interval)) {
    return json({ error: "The selected subscription plan is unavailable for payment." }, 404);
  }
  if (Number(plan.price_paise) !== amountPaise) {
    return json({ error: "The notification amount does not match the selected plan price." }, 409);
  }

  // This generated reference is a deduplication key, not a bank UTR or payment proof.
  const notificationReference = "NTF-" + fingerprint.slice(0, 32).toUpperCase();
  const { data: existing, error: existingError } = await user
    .from("billing_payment_submissions")
    .select("id,status")
    .eq("restaurant_id", restaurantId)
    .eq("utr_reference", notificationReference)
    .maybeSingle();
  if (existingError) return json({ error: "Could not check for a duplicate payment alert." }, 500);
  if (existing) {
    return json({ ok: true, duplicate: true, submissionId: existing.id, status: existing.status, provisionalAccess: false });
  }

  const note = [
    "[TAPMENU_NOTIFICATION_ALERT]",
    "UNVERIFIED PHONE NOTIFICATION — NOT A BANK RECEIPT OR UTR.",
    "Source app: " + sourceLabel + " (" + sourcePackage + ")",
    "Notification time: " + new Date(notificationAt).toISOString(),
    "Matched plan amount: INR " + (amountPaise / 100).toFixed(2),
    "Manual bank-statement verification is required before approval.",
  ].join(" ");

  const { data: submissionId, error: submitError } = await user.rpc("create_billing_payment_submission", {
    p_plan_id: planId,
    p_utr_reference: notificationReference,
    p_proof_url: "",
    p_customer_note: note,
  });
  if (submitError || !submissionId) {
    return json({ error: submitError?.message ?? "Could not submit the payment alert." }, 400);
  }

  return json({
    ok: true,
    duplicate: false,
    submissionId,
    status: "pending",
    provisionalAccess: false,
    message: "Payment alert received. The subscription remains unchanged until a Super Admin verifies the bank transaction.",
  });
});
