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
  const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const authorization = req.headers.get("Authorization") ?? "";
  if (!url || !anon || !serviceRole || !authorization.startsWith("Bearer ")) {
    return json({ error: "Sign in with an authorized TapMenu Super Admin account." }, 401);
  }

  const admin = createClient(url, anon, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await admin.auth.getUser();
  if (authError || !authData.user || !authData.user.email_confirmed_at) {
    return json({ error: "A verified TapMenu Super Admin sign-in is required." }, 401);
  }

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Invalid request body." }, 400); }

  const submissionId = String(body.submissionId ?? "");
  const sourcePackage = String(body.sourcePackage ?? "").slice(0, 180);
  const sourceLabel = String(body.sourceLabel ?? "").slice(0, 100);
  const fingerprint = String(body.eventFingerprint ?? "");
  const amountPaise = Number(body.amountPaise);
  const notificationAt = Number(body.notificationAt);

  if (!uuid.test(submissionId) || !fingerprintPattern.test(fingerprint)
    || !Number.isSafeInteger(amountPaise) || amountPaise <= 0
    || !Number.isSafeInteger(notificationAt) || !allowedSource(sourcePackage, sourceLabel)) {
    return json({ error: "The payment alert details are invalid or unsupported." }, 400);
  }

  const now = Date.now();
  if (notificationAt > now + 60_000 || notificationAt < now - 30 * 60_000) {
    return json({ error: "This notification is too old or has an invalid device timestamp. Refresh the app and try again." }, 400);
  }

  const { data: context, error: contextError } = await admin.rpc("get_my_tapmenu_context");
  if (contextError || !context || context.disabled || !context.is_platform_admin) {
    return json({ error: "An active TapMenu Super Admin account is required. Use the account that receives platform UPI credits." }, 403);
  }

  const service = createClient(url, serviceRole, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: payment, error: paymentError } = await service
    .from("billing_payment_submissions")
    .select("id,restaurant_id,plan_id,amount_paise,utr_reference,status,customer_note,created_at")
    .eq("id", submissionId)
    .maybeSingle();

  if (paymentError) return json({ error: "Could not load the selected payment request." }, 500);
  if (!payment || payment.status !== "pending" || !payment.customer_note?.includes("[TAPMENU_UPI_INTENT_REQUEST]")) {
    return json({ error: "This payment request is no longer pending or is not a TapMenu UPI checkout request." }, 404);
  }
  const eventMarker = "[TAPMENU_NOTIFICATION_EVENT:" + fingerprint + "]";
  const ambiguousMarker = "[TAPMENU_NOTIFICATION_AMBIGUOUS:" + fingerprint + "]";
  if (payment.customer_note?.includes(ambiguousMarker)) {
    return json({ ok: true, duplicate: true, submissionId, status: "pending", provisionalAccess: false, ambiguous: true });
  }
  if (payment.customer_note?.includes(eventMarker)) {
    return json({ ok: true, duplicate: true, submissionId, status: "pending", provisionalAccess: false });
  }
  if (Number(payment.amount_paise) !== amountPaise) {
    return json({ error: "The incoming notification amount does not match this payment request." }, 409);
  }
  if (new Date(payment.created_at).getTime() < now - 30 * 60_000) {
    return json({ error: "This payment request is older than 30 minutes. It remains pending for manual Super Admin review, but cannot be auto-matched to a phone alert." }, 409);
  }

  // One central UPI account receives all restaurant subscriptions. Amount alone cannot
  // distinguish two restaurants buying equal-priced plans, so only a unique open request
  // may be recorded as a review signal. Ambiguous requests remain pending for bank review.
  const cutoff = new Date(now - 30 * 60_000).toISOString();
  const { data: matchingRequests, error: matchingError } = await service
    .from("billing_payment_submissions")
    .select("id")
    .eq("status", "pending")
    .eq("amount_paise", amountPaise)
    .like("customer_note", "%[TAPMENU_UPI_INTENT_REQUEST]%")
    .gte("created_at", cutoff)
    .lte("created_at", new Date(notificationAt).toISOString());

  if (matchingError) return json({ error: "Could not check for other matching payment requests." }, 500);
  if (!matchingRequests || matchingRequests.length !== 1 || matchingRequests[0].id !== submissionId) {
    const ambiguousMarker = "[TAPMENU_NOTIFICATION_AMBIGUOUS:" + fingerprint + "]";
    await service.from("billing_payment_submissions")
      .update({
        customer_note: (payment.customer_note + " " + eventMarker + " " + ambiguousMarker + " Ambiguous same-amount phone alert; no automatic activation. Super Admin must match the bank credit manually.").slice(0, 1000),
        updated_at: new Date().toISOString(),
      })
      .eq("id", submissionId)
      .eq("status", "pending");
    return json({
      error: "More than one open TapMenu request has this amount. No restaurant was activated to avoid assigning the credit to the wrong customer. Super Admin must match the bank credit manually.",
      ambiguous: true,
    }, 409);
  }

  const note = [
    payment.customer_note,
    eventMarker,
    "[TAPMENU_NOTIFICATION_ALERT]",
    "UNVERIFIED PHONE NOTIFICATION — NOT A BANK RECEIPT OR UTR.",
    "Source app: " + sourceLabel + " (" + sourcePackage + ")",
    "Notification time: " + new Date(notificationAt).toISOString(),
    "Matched plan amount: INR " + (amountPaise / 100).toFixed(2),
    "Event fingerprint: " + fingerprint,
    "Manual bank-statement verification is required before approval.",
  ].join(" ");
  const { data: updated, error: updateError } = await service
    .from("billing_payment_submissions")
    .update({ customer_note: note, updated_at: new Date().toISOString() })
    .eq("id", submissionId)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();

  if (updateError || !updated) return json({ error: "The payment request changed while the alert was being matched. Refresh the queue." }, 409);

  return json({
    ok: true,
    duplicate: false,
    submissionId,
    status: "pending",
    provisionalAccess: false,
    message: "The phone notification was recorded as an unverified review signal. No subscription access was granted. Super Admin must independently verify the bank credit before approval.",
  });
});
