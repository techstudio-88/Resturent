import { readFileSync, existsSync } from "node:fs";
import assert from "node:assert/strict";
const manifest = readFileSync("app/manifest.ts", "utf8");
const worker = readFileSync("public/sw.js", "utf8");
const config = readFileSync("next.config.ts", "utf8");
const layout = readFileSync("app/layout.tsx", "utf8");
for (const [path, label] of [
  ["public/icons/icon-192.png", "192px install icon"],
  ["public/icons/icon-512.png", "512px install icon"],
  ["public/icons/icon.svg", "vector icon"],
]) assert.ok(existsSync(path), label + " must exist");
assert.match(manifest, /icon-192\.png.*192x192/s);
assert.match(manifest, /icon-512\.png.*512x512/s);
assert.match(manifest, /display:\s*"standalone"/);
assert.match(layout, /manifest:\s*"\/manifest\.webmanifest"/);
assert.match(layout, /icon-192\.png/);
assert.match(worker, /request\.mode === "navigate"/);
assert.match(worker, /tapmenu-static-/);
assert.match(worker, /_next\/static\//);
assert.doesNotMatch(worker, /supabase|\/api\//i);
assert.match(config, /no-cache, no-store, must-revalidate/);
console.log("PWA verification passed: manifest, install icons, offline fallback and cache isolation.");
