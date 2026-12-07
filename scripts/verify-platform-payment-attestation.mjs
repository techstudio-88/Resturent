import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const migration = readFileSync("supabase/migrations/20261207150000_super_admin_bank_verification_attestation.sql", "utf8");
const platform = readFileSync("app/platform/page.tsx", "utf8");
const analytics = readFileSync("app/analytics/page.tsx", "utf8");

assert.match(migration, /p_bank_credit_verified boolean/i);
assert.match(migration, /p_decision='approve' and p_bank_credit_verified is not true/i);
assert.match(migration, /tapmenu_private\.is_platform_admin\(\)/i);
assert.match(migration, /revoke all on function public\.platform_review_billing_payment\(uuid,text,text\) from public,anon,authenticated/i);
assert.match(migration, /grant execute on function public\.platform_review_billing_payment\(uuid,text,text,boolean\) to authenticated/i);
assert.match(migration, /bank_credit_independently_verified/i);
assert.match(platform, /p_bank_credit_verified:decision==="approve"&&bankVerifiedPayments\.has\(payment\.id\)/);
assert.ok(analytics.includes("{count:\"exact\"}"), "analytics source queries must count exact rows to detect truncation");
assert.ok(analytics.includes("Showing \"+ordersData.length.toLocaleString"), "analytics must warn when order rows are truncated");
assert.ok(analytics.includes("setDataWarning(loadWarnings.join(\" \"))"), "analytics must surface partial-data warnings");

assert.ok(migration.includes("if v_order.status not in ('served','completed') then"), "guest feedback must be limited to served or completed orders");
assert.ok(migration.includes("if p_decision is null or p_decision not in ('approve','reject') then"), "null decisions must fail closed");
assert.ok(migration.includes("if not found then raise exception 'The selected plan is no longer available.'; end if;"), "inactive or missing plans must not be approved");
assert.ok(migration.includes("This UTR/reference is already attached to another pending or approved payment."), "duplicate UTRs must be blocked server-side");
assert.ok(migration.includes("A rejection reason of at least 5 characters is required."), "payment rejection must be auditable");
console.log("Super Admin payment approval and guest feedback checks passed.");
