/* eslint-disable @typescript-eslint/ban-ts-comment */\n// @ts-nocheck -- Supabase Edge Function runs in the Deno runtime, not the Next.js TypeScript runtime.
import webpush from "npm:web-push@3.6.7";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

async function rest(path: string, init: RequestInit = {}) {
  const response = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json", ...(init.headers || {}) },
  });
  if (!response.ok) throw new Error(`Supabase REST ${response.status}: ${await response.text()}`);
  return response.status === 204 ? null : response.json();
}
function targetRoles(type: string): string[] {
  if (type === "new_order") return ["owner", "manager", "waiter", "kitchen"];
  if (type === "assist" || type === "service_request") return ["owner", "manager", "waiter"];
  if (type.includes("payment")) return ["owner", "manager", "cashier"];
  if (type.includes("stock")) return ["owner", "manager"];
  if (type === "order_ready") return ["waiter"];
  if (type.includes("delay")) return ["owner", "manager", "waiter", "kitchen"];
  return ["owner", "manager"];
}
function targetUrl(record: Record<string, unknown>): string {
  const type = String(record.type || "");
  const orderId = typeof record.order_id === "string" ? record.order_id : "";
  if (orderId && (type === "new_order" || type.includes("order"))) return `/orders?orderId=${encodeURIComponent(orderId)}`;
  if (type === "assist" || type === "service_request") return "/service-requests";
  if (type.includes("payment")) return "/cashier";
  if (type.includes("stock")) return "/inventory";
  return "/workspace";
}
Deno.serve(async (request) => {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!supabaseUrl || !serviceKey) return json({ error: "Push service is not configured" }, 503);
  try {
    const secrets = await rest("rpc/tapmenu_get_push_secrets", { method: "POST", body: "{}" }) as Record<string, string>;
    const providedSecret = request.headers.get("x-tapmenu-hook-secret") || "";
    if (!providedSecret || providedSecret !== secrets.tapmenu_push_hook_secret) return json({ error: "Unauthorized webhook" }, 401);
    if (!secrets.tapmenu_vapid_private_key || !secrets.tapmenu_vapid_public_key || !secrets.tapmenu_vapid_subject) return json({ error: "VAPID configuration is incomplete" }, 503);
    const payload = await request.json() as { record?: Record<string, unknown> };
    const record = payload.record || {};
    const restaurantId = String(record.restaurant_id || "");
    if (!/^[0-9a-f-]{36}$/i.test(restaurantId)) return json({ error: "Invalid restaurant" }, 400);
    const members = await rest(`restaurant_members?restaurant_id=eq.${restaurantId}&is_active=eq.true&select=user_id,role`) as Array<{ user_id: string; role: string }>;
    const roles = targetRoles(String(record.type || ""));
    const targetId = typeof record.target_id === "string" ? record.target_id : null;
    const recipientIds = members.filter((member) => targetId ? member.user_id === targetId : roles.includes(member.role)).map((member) => member.user_id);
    if (!recipientIds.length) return json({ delivered: 0, reason: "No subscribed recipients" });
    const inFilter = recipientIds.map((id) => `"${id}"`).join(",");
    const subscriptions = await rest(`push_subscriptions?restaurant_id=eq.${restaurantId}&user_id=in.(${encodeURIComponent(inFilter)})&select=id,endpoint,p256dh,auth`) as Array<{ id: string; endpoint: string; p256dh: string; auth: string }>;
    if (!subscriptions.length) return json({ delivered: 0, reason: "No device subscriptions" });
    webpush.setVapidDetails(secrets.tapmenu_vapid_subject, secrets.tapmenu_vapid_public_key, secrets.tapmenu_vapid_private_key);
    const type = String(record.type || "update");
    const destination = targetUrl(record);
    const notification = {
      title: String(record.title || "TapMenu update").slice(0, 90),
      body: String(record.body || "Open TapMenu to view the latest update.").slice(0, 180),
      icon: "/icons/icon-192.png", badge: "/icons/icon-192.png",
      tag: `tapmenu-${type}-${String(record.id || crypto.randomUUID())}`,
      data: { url: destination, notificationId: record.id || null, orderId: record.order_id || null },
    };
    let delivered = 0;
    const expired: string[] = [];
    await Promise.all(subscriptions.map(async (subscription) => {
      try {
        await webpush.sendNotification({ endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } }, JSON.stringify(notification), { TTL: 120, urgency: "high" });
        delivered += 1;
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) expired.push(subscription.id);
        else console.error("Push delivery failed", status || "unknown");
      }
    }));
    if (expired.length) {
      const ids = expired.map((id) => `"${id}"`).join(",");
      await rest(`push_subscriptions?id=in.(${encodeURIComponent(ids)})`, { method: "DELETE" });
    }
    if (delivered > 0 && record.id) await rest(`notifications?id=eq.${encodeURIComponent(String(record.id))}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ delivered_at: new Date().toISOString() }) });
    return json({ delivered, expired: expired.length });
  } catch (error) {
    console.error("TapMenu push handler failed", error);
    return json({ error: "Push delivery failed" }, 500);
  }
});
