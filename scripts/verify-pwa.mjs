import { readFileSync, existsSync } from "node:fs";
import assert from "node:assert/strict";
const manifest = readFileSync("app/manifest.ts", "utf8");
const worker = readFileSync("public/sw.js", "utf8");
const config = readFileSync("next.config.ts", "utf8");
const layout = readFileSync("app/layout.tsx", "utf8");
const installPrompt = readFileSync("components/pwa-install-prompt.tsx", "utf8");
const offlinePage = readFileSync("app/offline/page.tsx", "utf8");
const trialMigration = readFileSync("supabase/migrations/20261204242000_standardize_three_day_trial.sql", "utf8");
const signupPage = readFileSync("app/signup/page.tsx", "utf8");
const pricingPage = readFileSync("app/pricing/page.tsx", "utf8");
for (const [path, label] of [
  ["public/icons/icon-192.png", "192px install icon"],
  ["public/icons/icon-512.png", "512px install icon"],
  ["public/icons/icon.svg", "vector icon"],
  ["supabase/verification/three_day_trial_preflight.sql", "trial migration preflight"],
  ["docs/PRODUCTION_LAUNCH_SMOKE_TESTS.md", "production smoke-test guide"],
]) assert.ok(existsSync(path), label + " must exist");
assert.match(manifest, /icon-192\.png.*192x192/s);
assert.match(manifest, /icon-512\.png.*512x512/s);
assert.match(manifest, /display:\s*"standalone"/);
assert.match(layout, /manifest:\s*"\/manifest\.webmanifest"/);
assert.match(layout, /icon-192\.png/);
assert.match(installPrompt, /beforeinstallprompt/);
assert.match(installPrompt, /appinstalled/);
assert.match(installPrompt, /navigator\.serviceWorker\.register\("\/sw\.js"/);
assert.match(installPrompt, /Add to Home Screen/);
assert.match(worker, /request\.mode === "navigate"/);
assert.match(worker, /tapmenu-static-/);
assert.match(worker, /_next\/static\//);
assert.doesNotMatch(worker, /supabase|\/api\//i);
assert.match(offlinePage, /temporarily offline/i);
assert.match(config, /no-cache, no-store, must-revalidate/);
assert.match(trialMigration, /interval '3 days'/i);
assert.match(trialMigration, /trial_days',3/);
assert.doesNotMatch(trialMigration, /14[ -]days?/i);
assert.match(signupPage, /3-day trial/i);
assert.match(pricingPage, /Start 3-day trial/i);
console.log("TapMenu verification passed: PWA manifest/install flow/cache isolation and 3-day trial source-of-truth.");
