/* eslint-disable @typescript-eslint/ban-ts-comment, @typescript-eslint/no-explicit-any */
// @ts-nocheck -- Supabase Edge Functions run in Deno, outside the Next.js TypeScript project.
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

async function razorpayRequest(path: string, init: RequestInit = {}) {
  const response = await fetch("https://api.razorpay.com/v1" + path, {
    ...init,
    headers: {
      Authorization: basicAuth(),
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers ?? {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(data.error?.description ?? data.error?.reason ?? "Payment provider request failed."));
  return data;
}
const asObject = (v: unknown): Record<string, any> => v && typeof v === "object" ? v as Record<string, any> : {};
const moneyIsExact = (amount: unknown, expected: number) => Number.isSafeInteger(Number(amount)) && Number(amount) === expected;

async function verifyCapturedOrderPayment(orderId: string, paymentId: string, submission: Record<string, any>) {
  const [order, payment] = await Promise.all([
    razorpayRequest("/orders/" + encodeURIComponent(orderId)),
    razorpayRequest("/payments/" + encodeURIComponent(paymentId)),
  ]);
  if (order.id !== orderId || order.receipt !== submission.utr_reference || order.status !== "paid"
    || !moneyIsExact(order.amount_paid, Number(submission.amount_paise)) || Number(order.amount_due) !== 0
    || order.currency !== "INR" || !moneyIsExact(order.amount, Number(submission.amount_paise))
    || payment.order_id !== orderId || payment.status !== "captured" || payment.captured !== true
    || payment.currency !== "INR" || !moneyIsExact(payment.amount, Number(submission.amount_paise))) {
    throw new Error("Payment is not captured for this exact TapMenu order and plan amount.");
  }
  return payment;
}

async function verifyCapturedQrPayment(qrCodeId: string, paymentId: string, submission: Record<string, any>) {
  const [qr, collection] = await Promise.all([
    razorpayRequest("/payments/qr_codes/" + encodeURIComponent(qrCodeId)),
    razorpayRequest("/payments/qr_codes/" + encodeURIComponent(qrCodeId) + "/payments?count=100"),
  ]);
  const notes = asObject(qr.notes);
  const expected = Number(submission.amount_paise);
  if (qr.id !== qrCodeId || qr.type !== "upi_qr" || qr.usage !== "single_use" || qr.fixed_amount !== true
    || !moneyIsExact(qr.payment_amount, expected)
    || notes.tapmenu_submission_id !== submission.id
    || notes.tapmenu_restaurant_id !== submission.restaurant_id
    || notes.tapmenu_plan_id !== submission.plan_id
    || notes.tapmenu_reference !== submission.utr_reference) {
    throw new Error("This fixed-amount QR does not belong to the selected TapMenu payment.");
  }
  const items = Array.isArray(collection.items) ? collection.items : [];
  const captured = items.filter((p: Record<string, any>) =>
    p.status === "captured" && p.captured === true && p.currency === "INR" && moneyIsExact(p.amount, expected)
  );
  if (captured.length !== 1 || captured[0].id !== paymentId) {
    throw new Error("The QR payment is not uniquely captured for the exact TapMenu plan amount.");
  }
  const payment = await razorpayRequest("/payments/" + encodeURIComponent(paymentId));
  if (payment.id !== paymentId || payment.status !== "captured" || payment.captured !== true
    || payment.currency !== "INR" || !moneyIsExact(payment.amount, expected)
    || (payment.method && payment.method !== "upi")) {
    throw new Error("The UPI QR payment has not been captured for the exact amount.");
  }
  return payment;
}

async function activateVerifiedSubmission(submission: Record<string, any>, payment: Record<string, any>, channel: "checkout" | "upi_qr", providerRef: string) {
  const admin = adminClient();
  if (submission.status === "approved") return { ok: true, status: "approved", alreadyApproved: true };
  if (submission.status !== "pending") throw new Error("This payment submission is no longer pending.");

  const { data: plan, error: planError } = await admin.from("subscription_plans")
    .select("id,name,billing_interval")
    .eq("id", submission.plan_id).maybeSingle();
  if (planError || !plan || !["monthly", "yearly"].includes(plan.billing_interval)
    || Number(submission.amount_paise) <= 0 || !Number.isSafeInteger(Number(submission.amount_paise))) {
    throw new Error("The original TapMenu plan details for this payment could not be confirmed.");
  }

  const paidAt = new Date(Number(payment.created_at) * 1000);
  if (!Number.isFinite(paidAt.getTime())) throw new Error("The provider payment timestamp is invalid.");

  // Claim the pending row before changing subscription access. A repeated webhook
  // for the same provider payment can safely resume; a different payment cannot.
  const claimNote = "[TAPMENU_GATEWAY_PROCESSING] " + channel + " " + providerRef;
  const existingNote = String(submission.admin_note ?? "");
  if (existingNote.startsWith("[TAPMENU_GATEWAY_PROCESSING]")) {
    const age = Date.now() - new Date(submission.updated_at).getTime();
    if (Number.isFinite(age) && age < 3 * 60_000) throw new Error("This payment is already being verified. Please check again shortly.");
  }
  if (!existingNote.startsWith("[TAPMENU_GATEWAY_PROCESSING]") || existingNote !== claimNote) {
    const { data: claimed, error: claimError } = await admin.from("billing_payment_submissions")
      .update({ admin_note: claimNote, updated_at: new Date().toISOString() })
      .eq("id", submission.id).eq("status", "pending").eq("admin_note", existingNote)
      .select("id").maybeSingle();
    if (claimError || !claimed) {
      const { data: latest } = await admin.from("billing_payment_submissions")
        .select("status").eq("id", submission.id).maybeSingle();
      if (latest?.status === "approved") return { ok: true, status: "approved", alreadyApproved: true };
      throw new Error("This payment is being processed by another verification request.");
    }
  }

  try {
    const { data: current, error: currentError } = await admin.from("subscriptions")
      .select("status,plan_id,starts_at,current_period_end").eq("restaurant_id", submission.restaurant_id).maybeSingle();
    if (currentError) throw new Error("Could not read the current subscription.");

    const { data: priorAudit, error: auditReadError } = await admin.from("platform_audit_logs")
      .select("id,metadata").eq("target_type", "billing_payment").eq("target_id", submission.id)
      .eq("action", "billing.payment_approved_gateway").limit(1).maybeSingle();
    if (auditReadError) throw new Error("Could not check the gateway payment audit trail.");
    const priorMetadata = asObject(priorAudit?.metadata);
    if (priorAudit && priorMetadata.provider_payment_id !== payment.id) {
      throw new Error("A different provider payment is already associated with this submission.");
    }

    const samePaymentAlreadyApplied = Boolean(priorAudit)
      || (current?.plan_id === submission.plan_id
        && current?.starts_at
        && new Date(current.starts_at).getTime() === paidAt.getTime()
        && existingNote.includes(providerRef));
    if (!samePaymentAlreadyApplied) {
      const currentEnd = current?.current_period_end ? new Date(current.current_period_end) : null;
      const extendExistingPeriod = Boolean(currentEnd
        && ["active", "trialing", "past_due"].includes(String(current?.status ?? ""))
        && currentEnd.getTime() > paidAt.getTime());
      const base = extendExistingPeriod && currentEnd ? currentEnd : paidAt;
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

    const { error: restaurantError } = await admin.from("restaurants")
      .update({ plan_id: submission.plan_id }).eq("id", submission.restaurant_id);
    if (restaurantError) throw new Error("Payment is verified, but workspace plan sync needs a retry.");

    if (!priorAudit) {
      const { error: auditError } = await admin.from("platform_audit_logs").insert({
        actor_user_id: null,
        restaurant_id: submission.restaurant_id,
        action: "billing.payment_approved_gateway",
        target_type: "billing_payment",
        target_id: submission.id,
        metadata: {
          plan_id: submission.plan_id,
          plan_name: plan.name,
          amount_paise: Number(submission.amount_paise),
          provider: "razorpay",
          channel,
          provider_payment_id: String(payment.id),
          provider_reference: providerRef,
        },
      });
      if (auditError) throw new Error("Payment was captured, but the audit record needs a retry.");
    }

    const { data: approved, error: paymentUpdateError } = await admin.from("billing_payment_submissions")
      .update({
        status: "approved",
        reviewed_at: paidAt.toISOString(),
        admin_note: "Automatically verified by Razorpay. " + channel + " payment ID: " + String(payment.id),
        updated_at: new Date().toISOString(),
      })
      .eq("id", submission.id).eq("status", "pending")
      .select("id").maybeSingle();
    if (paymentUpdateError) throw new Error("Payment is verified, but approval status needs a retry.");
    if (!approved) {
      const { data: latest } = await admin.from("billing_payment_submissions")
        .select("status").eq("id", submission.id).maybeSingle();
      if (latest?.status !== "approved") throw new Error("Payment verification is waiting for a safe retry.");
    }
    return { ok: true, status: "approved", alreadyApproved: false };
  } catch (error) {
    await admin.from("billing_payment_submissions")
      .update({ admin_note: "[TAPMENU_GATEWAY_RETRY] " + channel + " " + providerRef + " " + String(error instanceof Error ? error.message : "Verification retry required.").slice(0, 700), updated_at: new Date().toISOString() })
      .eq("id", submission.id).eq("status", "pending");
    throw error;
  }
}

async function findSubmissionByReceipt(receipt: string) {
  const { data, error } = await adminClient().from("billing_payment_submissions")
    .select("*").eq("utr_reference", receipt).maybeSingle();
  if (error || !data) throw new Error("No TapMenu payment submission matches this provider receipt.");
  return data;
}
async function findSubmissionById(id: string) {
  const { data, error } = await adminClient().from("billing_payment_submissions").select("*").eq("id", id).maybeSingle();
  if (error || !data) throw new Error("TapMenu payment submission was not found.");
  return data;
}

async function processWebhook(raw: string) {
  let event: Record<string, any>;
  try { event = JSON.parse(raw); } catch { throw new Error("Invalid webhook body."); }
  if (event.event === "payment.captured") {
    const entity = asObject(event.payload?.payment?.entity);
    const orderId = String(entity.order_id ?? "");
    const paymentId = String(entity.id ?? "");
    if (!orderId || !paymentId) throw new Error("Webhook payment details are incomplete.");
    const order = await razorpayRequest("/orders/" + encodeURIComponent(orderId));
    const submission = await findSubmissionByReceipt(String(order.receipt ?? ""));
    const payment = await verifyCapturedOrderPayment(orderId, paymentId, submission);
    return await activateVerifiedSubmission(submission, payment, "checkout", orderId);
  }
  if (event.event === "qr_code.credited") {
    const paymentEntity = asObject(event.payload?.payment?.entity);
    const qrEntity = asObject(event.payload?.qr_code?.entity);
    const qrCodeId = String(qrEntity.id ?? "");
    const paymentId = String(paymentEntity.id ?? "");
    const notes = asObject(qrEntity.notes);
    const submissionId = String(notes.tapmenu_submission_id ?? "");
    if (!qrCodeId || !paymentId || !submissionId) throw new Error("QR webhook is missing its TapMenu reference.");
    const submission = await findSubmissionById(submissionId);
    const payment = await verifyCapturedQrPayment(qrCodeId, paymentId, submission);
    return await activateVerifiedSubmission(submission, payment, "upi_qr", qrCodeId);
  }
  return { ok: true, ignored: true };
}

async function handleWebhook(req: Request) {
  const secret = env("RAZORPAY_WEBHOOK_SECRET");
  if (!secret) return json({ error: "Webhook is not configured." }, 503);
  const raw = await req.text();
  const supplied = req.headers.get("x-razorpay-signature") ?? "";
  const expected = await hmac(secret, raw);
  if (!supplied || !safeEqual(expected, supplied.toLowerCase())) return json({ error: "Invalid webhook signature." }, 401);
  try { return json(await processWebhook(raw)); }
  catch (error) { return json({ error: error instanceof Error ? error.message : "Webhook processing failed." }, 409); }
}

async function ownerContext(authorization: string, supabaseUrl: string, anonKey: string) {
  const user = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await user.auth.getUser();
  if (authError || !authData.user || !authData.user.email_confirmed_at) throw new Error("A verified TapMenu sign-in is required.");
  const { data: context, error: contextError } = await user.rpc("get_my_billing_context");
  if (contextError || !context || context.disabled || context.is_platform_admin) throw new Error("An active Owner workspace is required.");
  const memberships = context.memberships ?? [];
  const owners = memberships.filter((m: Record<string, unknown>) => m.role === "owner" && m.status === "active");
  if (memberships.length !== 1 || owners.length !== 1) throw new Error("Use an account that owns exactly one active TapMenu workspace.");
  return { user, restaurantId: String(owners[0].restaurant_id ?? "") };
}

async function handleOwnerAction(req: Request, body: Record<string, unknown>) {
  const authorization = req.headers.get("Authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) return json({ error: "Sign in to TapMenu first." }, 401);
  const supabaseUrl = env("SUPABASE_URL");
  const anonKey = env("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !anonKey || !providerReady()) return json({ error: "Online payments are not configured yet." }, 503);

  const { user, restaurantId } = await ownerContext(authorization, supabaseUrl, anonKey);
  const action = String(body.action ?? "");

  if (action === "create-payment") {
    const planId = String(body.planId ?? "");
    const { data: plan, error: planError } = await user.from("subscription_plans")
      .select("id,name,price_paise,billing_interval,is_active")
      .eq("id", planId).eq("is_active", true).maybeSingle();
    if (planError || !plan || Number(plan.price_paise) <= 0 || !["monthly", "yearly"].includes(plan.billing_interval)) {
      return json({ error: "Choose an active paid monthly or yearly plan." }, 404);
    }

    const receipt = "TM-" + crypto.randomUUID().replaceAll("-", "").slice(0, 28).toUpperCase();
    const { data: submissionId, error: submissionError } = await user.rpc("create_billing_payment_submission", {
      p_plan_id: plan.id,
      p_utr_reference: receipt,
      p_proof_url: "",
      p_customer_note: "[TAPMENU_RAZORPAY] Pending provider verification. Fixed plan price will be confirmed by TapMenu.",
    });
    if (submissionError || !submissionId) return json({ error: "Could not create the TapMenu payment record. No payment has been taken." }, 400);

    const admin = adminClient();
    const { data: submission, error: submissionReadError } = await admin.from("billing_payment_submissions")
      .select("id,restaurant_id,plan_id,amount_paise,utr_reference,status,customer_note,admin_note,updated_at")
      .eq("id", submissionId).eq("restaurant_id", restaurantId).maybeSingle();
    if (submissionReadError || !submission) return json({ error: "Could not confirm the server-generated plan amount." }, 500);
    const amount = Number(submission.amount_paise);
    if (!Number.isSafeInteger(amount) || amount <= 0) return json({ error: "The selected plan amount is invalid." }, 400);

    // Dedicated single-use fixed-amount UPI QR is optional and must be enabled by Razorpay.
    // Never create a checkout order alongside a live QR for the same submission.
    let qr: Record<string, any> | null = null;
    const closeBy = Math.floor(Date.now() / 1000) + 60 * 60;
    try {
      qr = await razorpayRequest("/payments/qr_codes", {
        method: "POST",
        body: JSON.stringify({
          type: "upi_qr",
          name: "TapMenu " + String(plan.name).slice(0, 40),
          usage: "single_use",
          fixed_amount: true,
          payment_amount: amount,
          description: "TapMenu " + String(plan.name).slice(0, 100) + " subscription",
          close_by: closeBy,
          notes: {
            tapmenu_submission_id: String(submission.id),
            tapmenu_restaurant_id: restaurantId,
            tapmenu_plan_id: String(plan.id),
            tapmenu_reference: receipt,
          },
        }),
      });
    } catch {
      // The dedicated QR API may be disabled on this merchant account; Standard Checkout is the fallback.
    }
    if (qr?.id) {
      const rawImageUrl = String(qr.image_url ?? "");
      const rawShortUrl = String(qr.short_url ?? "");
      const safeProviderUrl = (value: string) => {
        try {
          const parsed = new URL(value);
          return parsed.protocol === "https:" && parsed.hostname === "rzp.io" ? value : "";
        } catch { return ""; }
      };
      const imageUrl = safeProviderUrl(rawImageUrl);
      const shortUrl = safeProviderUrl(rawShortUrl);
      const { error: noteError } = await admin.from("billing_payment_submissions")
        .update({ customer_note: "[TAPMENU_RAZORPAY] Fixed-amount single-use UPI QR. QR: " + qr.id, updated_at: new Date().toISOString() })
        .eq("id", submission.id).eq("status", "pending");
      if (noteError) {
        return json({ error: "The payment QR was created, but TapMenu could not save its secure reference. Do not create another payment; contact support." }, 500);
      }
      if (!imageUrl && !shortUrl) {
        return json({ error: "Razorpay created the payment QR but did not return a usable secure QR link. Do not retry this payment; contact TapMenu support." }, 502);
      }
      return json({
        ok: true, mode: "upi_qr", keyId: env("RAZORPAY_KEY_ID"), submissionId,
        amount, currency: "INR", planName: plan.name,
        qrCodeId: qr.id, qrImageUrl: imageUrl, qrShortUrl: shortUrl,
        closeBy: Number(qr.close_by ?? closeBy),
        description: "TapMenu " + plan.name + " subscription",
      });
    }

    let order: Record<string, any>;
    try {
      order = await razorpayRequest("/orders", {
        method: "POST",
        body: JSON.stringify({
          amount, currency: "INR", receipt,
          notes: { tapmenu_restaurant_id: restaurantId, tapmenu_plan_id: plan.id, tapmenu_submission_id: submission.id },
        }),
      });
    } catch {
      await admin.from("billing_payment_submissions").update({
        status: "rejected", reviewed_at: new Date().toISOString(),
        admin_note: "Gateway order could not be created; no payment was taken.",
        updated_at: new Date().toISOString(),
      }).eq("id", submission.id).eq("status", "pending");
      return json({ error: "Razorpay could not create this payment. No payment has been taken." }, 502);
    }
    return json({
      ok: true, mode: "checkout", keyId: env("RAZORPAY_KEY_ID"),
      orderId: order.id, submissionId, amount, currency: "INR",
      planName: plan.name, description: "TapMenu " + plan.name + " subscription",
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
    if (submissionError || !submission || !submission.customer_note.startsWith("[TAPMENU_RAZORPAY]")) {
      return json({ error: "This payment does not belong to the signed-in workspace." }, 403);
    }
    const payment = await verifyCapturedOrderPayment(orderId, paymentId, submission);
    return json(await activateVerifiedSubmission(submission, payment, "checkout", orderId));
  }

  if (action === "check-payment") {
    const submissionId = String(body.submissionId ?? "");
    const qrCodeId = String(body.qrCodeId ?? "");
    const orderId = String(body.orderId ?? "");
    if (!submissionId || (!qrCodeId && !orderId)) return json({ error: "Payment status details are incomplete." }, 400);
    const { data: submission, error: submissionError } = await user.from("billing_payment_submissions")
      .select("*").eq("id", submissionId).eq("restaurant_id", restaurantId).maybeSingle();
    if (submissionError || !submission || !submission.customer_note.startsWith("[TAPMENU_RAZORPAY]")) {
      return json({ error: "This payment does not belong to the signed-in workspace." }, 403);
    }
    if (submission.status === "approved") return json({ ok: true, status: "approved" });
    if (submission.status !== "pending") return json({ ok: true, status: submission.status });

    if (qrCodeId) {
      if (!submission.customer_note.includes("QR: " + qrCodeId)) return json({ error: "The QR does not match this payment submission." }, 403);
      const qr = await razorpayRequest("/payments/qr_codes/" + encodeURIComponent(qrCodeId));
      const notes = asObject(qr.notes);
      if (notes.tapmenu_submission_id !== submission.id || notes.tapmenu_restaurant_id !== restaurantId) {
        return json({ error: "The QR payment reference does not match this workspace." }, 403);
      }
      const collection = await razorpayRequest("/payments/qr_codes/" + encodeURIComponent(qrCodeId) + "/payments?count=100");
      const captured = (Array.isArray(collection.items) ? collection.items : []).filter((p: Record<string, any>) =>
        p.status === "captured" && p.captured === true && p.currency === "INR" && moneyIsExact(p.amount, Number(submission.amount_paise))
      );
      if (captured.length !== 1) {
        const expired = qr.status === "closed" && Number(qr.close_by ?? 0) * 1000 < Date.now()
          && Number(qr.payments_count_received ?? 0) === 0;
        return json({ ok: true, status: expired ? "expired" : "pending" });
      }
      const payment = await verifyCapturedQrPayment(qrCodeId, String(captured[0].id), submission);
      return json(await activateVerifiedSubmission(submission, payment, "upi_qr", qrCodeId));
    }

    const order = await razorpayRequest("/orders/" + encodeURIComponent(orderId));
    if (order.receipt !== submission.utr_reference || !moneyIsExact(order.amount, Number(submission.amount_paise)) || order.currency !== "INR") {
      return json({ error: "The checkout order does not match this payment submission." }, 403);
    }
    const collection = await razorpayRequest("/orders/" + encodeURIComponent(orderId) + "/payments?count=100");
    const captured = (Array.isArray(collection.items) ? collection.items : []).filter((p: Record<string, any>) =>
      p.status === "captured" && p.captured === true && p.currency === "INR" && moneyIsExact(p.amount, Number(submission.amount_paise))
    );
    if (captured.length !== 1) return json({ ok: true, status: "pending" });
    const payment = await verifyCapturedOrderPayment(orderId, String(captured[0].id), submission);
    return json(await activateVerifiedSubmission(submission, payment, "checkout", orderId));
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
