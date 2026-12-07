import { getSeatLayout } from "../lib/seat-layout.mjs";

const checks = [
  ["3 seats form a triangular circle", () => {
    const points = getSeatLayout(3);
    return points.length === 3 && points.every(({ x, y }) => Math.abs(Math.hypot(x, y) - 47) <= 1);
  }],
  ["4 seats form a square layout", () => {
    const points = getSeatLayout(4);
    return JSON.stringify(points) === JSON.stringify([
      { x: -48, y: -31 }, { x: 48, y: -31 },
      { x: 48, y: 31 }, { x: -48, y: 31 },
    ]);
  }],
  ["5 seats are distributed across all four rectangle sides", () => {
    const points = getSeatLayout(5);
    return points.length === 5 &&
      points.filter((point) => point.y === -34).length === 2 &&
      points.filter((point) => point.y === 34).length === 1 &&
      points.filter((point) => point.x === -58).length === 1 &&
      points.filter((point) => point.x === 58).length === 1;
  }],
  ["6 seats balance across opposite rectangle sides", () => {
    const points = getSeatLayout(6);
    return points.length === 6 &&
      points.filter((point) => point.y === -34).length === 2 &&
      points.filter((point) => point.y === 34).length === 2 &&
      points.filter((point) => point.x === -58).length === 1 &&
      points.filter((point) => point.x === 58).length === 1;
  }],
  ["7 seats remain balanced around the rectangle", () => {
    const points = getSeatLayout(7);
    return points.length === 7 &&
      points.filter((point) => point.y === -34).length === 2 &&
      points.filter((point) => point.y === 34).length === 2 &&
      points.filter((point) => point.x === -58).length === 1 &&
      points.filter((point) => point.x === 58).length === 2;
  }],
  ["all supported counts have unique, in-bounds positions", () => {
    for (let count = 1; count <= 30; count += 1) {
      const points = getSeatLayout(count);
      if (points.length !== count || new Set(points.map(({ x, y }) => `${x},${y}`)).size !== count) return false;
      if (points.some(({ x, y }) => !Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 58 || Math.abs(y) > 47)) return false;
    }
    return true;
  }],
];

let failed = 0;
for (const [name, check] of checks) {
  const passed = check();
  process.stdout.write(`${passed ? "PASS" : "FAIL"} ${name}\n`);
  if (!passed) failed += 1;
}
if (failed) {
  process.stderr.write(`\n${failed} seat-layout regression check(s) failed.\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`\nAll ${checks.length} seat-layout regression checks passed.\n`);
}
