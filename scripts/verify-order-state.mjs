import { readFileSync } from "node:fs";
import { join } from "node:path";

const migrationPath = join(
  process.cwd(),
  "supabase/migrations/20261206190000_harden_order_status_transitions.sql",
);
const sql = readFileSync(migrationPath, "utf8");

const checks = [
  [
    "generic order RPC excludes Kitchen role",
    /if v_role not in \('owner','manager','waiter'\) then[\s\S]*?Kitchen staff must use the station-scoped Kitchen workflow/.test(sql),
  ],
  [
    "pending confirmation cannot bypass waiter verification",
    /v_order\.status = 'pending_confirmation'[\s\S]*?must be verified through the waiter queue/.test(sql),
  ],
  [
    "closed orders cannot be reopened",
    /v_order\.status in \('completed','cancelled','rejected','expired'\)/.test(sql),
  ],
  [
    "Kitchen station RPC validates active restaurant station",
    /ks\.id = p_station_id[\s\S]*?ks\.restaurant_id = v_restaurant_id[\s\S]*?ks\.active = true/.test(sql),
  ],
  [
    "Kitchen station RPC enforces staff station assignment",
    /can_read_kitchen_station\(v_restaurant_id,p_station_id\)/.test(sql),
  ],
  [
    "Kitchen item RPC enforces station assignment",
    /from public\.kitchen_station_staff[\s\S]*?station_id = v_station_id[\s\S]*?user_id = v_actor/.test(sql),
  ],
  [
    "parent order becomes Ready only when all order items have Ready kitchen rows",
    /not exists \(\s*select 1 from public\.order_items oi[\s\S]*?not exists \(select 1 from public\.kitchen_order_items koi where koi\.order_item_id = oi\.id\)[\s\S]*?koi\.status <> 'ready'[\s\S]*?set status = 'ready'/.test(sql),
  ],
  [
    "station RPC parent status changes are written to order history",
    (sql.match(/insert into public\.order_status_history\(order_id,restaurant_id,from_status,to_status,actor_name,note\)/g) ?? []).length >= 4,
  ],
  [
    "public and anon cannot execute staff status RPCs",
    (sql.match(/revoke all on function public\.staff_change_[^(]+\([^;]+ from public, anon;/g) ?? []).length === 3,
  ],
];

let failed = 0;
for (const [name, passed] of checks) {
  process.stdout.write(`${passed ? "PASS" : "FAIL"} ${name}\n`);
  if (!passed) failed += 1;
}

if (failed > 0) {
  process.stderr.write(`\n${failed} order-state regression check(s) failed.\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`\nAll ${checks.length} order-state regression checks passed.\n`);
}
