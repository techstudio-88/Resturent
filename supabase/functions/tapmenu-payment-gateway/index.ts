import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-razorpay-signature",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const env = (key: string) => Deno.env.get(key) ?? "";
const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((v) => v.toString(16).padStart(2, "0")).join("");
const hmac = async (secret: string, message: string) => {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
};
const safeEqual = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};
const basicAuth = () => "Basic " + btoa(env("RAZORPAY_KEY_ID") + ":" + env("RAZORPAY_KEY_SECRET"));
const adminClient = () => createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});
const providerReady = () => Boolean(env("RAZORPAY_KEY_ID") && env("RAZORPAY_KEY_SECRET") && env("SUPABASE_SERVICE_ROLE_KEY"));

async function razorpayGet(path: string) {
  const response = await fetch("https://api.razorpay.com/v1" + path, {
    headers: { Authorization: basicAuth() },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error("Payment provider could not confirm this transaction.");
  return data;
}

async function verifyCapturedPayment(orderId: string, paymentId: string, expectedPaise: number) {
  const payment = await razorpayGet("/payments/" + encodeURIComponent(paymentId));
  if (payment.order_id !== orderId || payment.status !== "captured"
    || Number(payment.amount) !== expectedPaise || payment.currency !== "INR") {
    throw new Error("Payment is not captured for the exact TapMenu plan amount.");
  }
  return payment;
}

async function activateVerifiedSubmission(submission: Record<string, any>, payment: Record<string, any>) {
  const admin = adminClient();
  if (submission.status === "approved") return { ok: true, alreadyApproved: true };
  if (submission.status !== "pending") throw new Error("This payment submission is no longer pending.");

  const { data: plan, error: planError } = await admin.from("subscription_plans")
    .select("id,name,price_paise,billing_interval,is_active")
    .eq("id", submission.plan_id).eq("is_active", true).maybeSingle();
  if (planError || !plan || Number(plan.price_paise) !== Number(submission.amount_paise)
    || Number(payment.amount) !== Number(submission.amount_paise)
    || !["monthly", "yearly"].includes(plan.billing_interval)) {
    throw new Error("The plan price or billing interval no longer matches this payment.");
  }

  const paidAt = new Date(Number(payment.created_at) * 1000);
  if (!Number.isFinite(paidAt.getTime())) throw new Error("The provider payment timestamp is invalid.");
  const { data: current, error: currentError } = await admin.from("subscriptions")
    .select("status,starts_at,current_period_end").eq("restaurant_id", submission.restaurant_id).maybeSingle();
  if (currentError) throw new Error("Could not read the current subscription.");

  // Webhook and checkout verification can arrive together. A matching start timestamp
  // means this exact captured payment has already applied its subscription period.
  const samePaymentAlreadyApplied = current?.starts_at
    && new Date(current.starts_at).getTime() === paidAt.getTime();
  if (!samePaymentAlreadyApplied) {
    const currentEnd = current?.current_period_end ? new Date(current.current_period_end) : null;
    const base = currentEnd && currentEnd.getTime() > paidAt.getTime() ? currentEnd : paidAt;
    const nextEnd = new Date(base);
    if (plan.billing_interval === "yearly") nextEnd.setUTCFullYear(nextEnd.getUTCFullYear() + 1);
    else nextEnd.setUTCMonth(nextEnd.getUTCMonth() + 1);

    const { error: subscriptionError } = await admin.from("subscriptions").upsert({
      restaurant_id: submission.restaurant_id,
      plan_id: submission.plan_id,
      status: "active",
      starts_at: paidAt.toISOString(),
      current_period_end: nextEnd.toISOString(),
      updated_at: new Date().toISOString(),
    }, { onConflict: "restaurant_id" });
    if (subscriptionError) throw new Error("Payment is verified, but subscription activation needs a retry.");

  }

  // Keep this sync outside the idempotency branch so a retry can repair a
  // partial failure after the subscription row was already written.
  const { error: restaurantError } = await admin.from("restaurants")
    .update({ plan_id: submission.plan_id }).eq("id", submission.restaurant_id);
  if (restaurantError) throw new Error("Payment is verified, but workspace plan sync needs a retry.");

  const { error: paymentUpdateError } = await admin.from("billing_payment_submissions")
    .update({
      status: "approved",
      reviewed_at: paidAt.toISOString(),
      admin_note: "Automatically verified by Razorpay. Captured payment ID: " + String(payment.id),
      updated_at: new Date().toISOString(),
    })
    .eq("id", submission.id).eq("status", "pending");
  if (paymentUpdateError) throw new Error("Payment is verified, but approval status needs a retry.");
  return { ok: true, alreadyApproved: false };
}

async function findSubmissionByReceipt(receipt: string) {
  const { data, error } = await adminClient().from("billing_payment_submissions")
    .select("*").eq("utr_reference", receipt).maybeSingle();
  if (error || !data) throw new Error("No TapMenu payment submission matches this provider order.");
  return data;
}

async function handleWebhook(req: Request) {
  const secret = env("RAZORPAY_WEBHOOK_SECRET");
  if (!secret) return json({ error: "Webhook is not configured." }, 503);
  const raw = await req.text();
  const supplied = req.headers.get("x-razorpay-signature") ?? "";
  const expected = await hmac(secret, raw);
  if (!supplied || !safeEqual(expected, supplied.toLowerCase())) return json({ error: "Invalid webhook signature." }, 401);

  let event: Record<string, any>;
  try { event = JSON.parse(raw); } catch { return json({ error: "Invalid webhook body." }, 400); }
  if (event.event !== "payment.captured") return json({ ok: true, ignored: true });

  const paymentEntity = event.payload?.payment?.entity;
  const orderId = String(paymentEntity?.order_id ?? "");
  const paymentId = String(paymentEntity?.id ?? "");
  if (!orderId || !paymentId) return json({ error: "Webhook payment details are incomplete." }, 400);

  try {
    const order = await razorpayGet("/orders/" + encodeURIComponent(orderId));
    const submission = await findSubmissionByReceipt(String(order.receipt ?? ""));
    const payment = await verifyCapturedPayment(orderId, paymentId, Number(submission.amount_paise));
    const result = await activateVerifiedSubmission(submission, payment);
    return json({ ok: true, ...result });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Webhook processing failed." }, 409);
  }
}

async function handleOwnerAction(req: Request, body: Record<string, unknown>) {
  const authorization = req.headers.get("Authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) return json({ error: "Sign in to TapMenu first." }, 401);
  const supabaseUrl = env("SUPABASE_URL");
  const anonKey = env("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !anonKey || !providerReady()) return json({ error: "Online payments are not configured yet." }, 503);

  const user = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await user.auth.getUser();
  if (authError || !authData.user || !authData.user.email_confirmed_at) return json({ error: "A verified TapMenu sign-in is required." }, 401);

  const { data: context, error: contextError } = await user.rpc("get_my_billing_context");
  if (contextError || !context || context.disabled || context.is_platform_admin) return json({ error: "An active Owner workspace is required." }, 403);
  const memberships = context.memberships ?? [];
  const owners = memberships.filter((m: Record<string, unknown>) => m.role === "owner" && m.status === "active");
  if (memberships.length !== 1 || owners.length !== 1) return json({ error: "Use an account that owns exactly one active TapMenu workspace." }, 403);
  const restaurantId = String(owners[0].restaurant_id ?? "");

  const action = String(body.action ?? "");
  if (action === "create-order") {
    const planId = String(body.planId ?? "");
    const { data: plan, error: planError } = await user.from("subscription_plans")
      .select("id,name,price_paise,billing_interval,is_active")
      .eq("id", planId).eq("is_active", true).maybeSingle();
    if (planError || !plan || Number(plan.price_paise) <= 0 || !["monthly", "yearly"].includes(plan.billing_interval)) {
      return json({ error: "Choose an active paid monthly or yearly plan." }, 404);
    }

    const receipt = "TM-" + crypto.randomUUID().replaceAll("-", "").slice(0, 28).toUpperCase();
    const amount = Number(plan.price_paise);
    const providerResponse = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: { Authorization: basicAuth(), "Content-Type": "application/json" },
      body: JSON.stringify({
        amount,
        currency: "INR",
        receipt,
        notes: { tapmenu_restaurant_id: restaurantId, tapmenu_plan_id: plan.id },
      }),
    });
    const providerOrder = await providerResponse.json().catch(() => ({}));
    if (!providerResponse.ok || !providerOrder.id) return json({ error: "Razorpay could not create this payment. Please try again." }, 502);

    const { data: submissionId, error: submissionError } = await user.rpc("create_billing_payment_submission", {
      p_plan_id: plan.id,
      p_utr_reference: receipt,
      p_proof_url: "",
      p_customer_note: "[TAPMENU_RAZORPAY] Pending provider verification. Order: " + providerOrder.id,
    });
    if (submissionError || !submissionId) return json({ error: "Could not create the TapMenu payment record. No payment has been taken." }, 400);

    return json({
      ok: true,
      keyId: env("RAZORPAY_KEY_ID"),
      orderId: providerOrder.id,
      submissionId,
      amount,
      currency: "INR",
      planName: plan.name,
      description: "TapMenu " + plan.name + " subscription",
    });
  }

  if (action === "verify-payment") {
    const submissionId = String(body.submissionId ?? "");
    const orderId = String(body.orderId ?? "");
    const paymentId = String(body.paymentId ?? "");
    const signature = String(body.signature ?? "");
    if (!submissionId || !orderId || !paymentId || !signature) return json({ error: "Payment verification details are incomplete." }, 400);

    const expected = await hmac(env("RAZORPAY_KEY_SECRET"), orderId + "|" + paymentId);
    if (!safeEqual(expected, signature.toLowerCase())) return json({ error: "Payment signature verification failed." }, 401);

    const { data: submission, error: submissionError } = await user.from("billing_payment_submissions")
      .select("*").eq("id", submissionId).eq("restaurant_id", restaurantId).maybeSingle();
    if (submissionError || !submission || !submission.customer_note.includes("Order: " + orderId)) {
      return json({ error: "This payment does not belong to the signed-in workspace." }, 403);
    }
    if (submission.status === "approved") return json({ ok: true, alreadyApproved: true });
    const payment = await verifyCapturedPayment(orderId, paymentId, Number(submission.amount_paise));
    const result = await activateVerifiedSubmission(submission, payment);
    return json({ ok: true, ...result });
  }

  return json({ error: "Unsupported payment action." }, 400);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (req.headers.has("x-razorpay-signature")) return await handleWebhook(req);
  try {
    const body = await req.json();
    return await handleOwnerAction(req, body);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Payment request failed." }, 400);
  }
});
