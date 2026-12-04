# TapMenu production launch smoke tests

This checklist separates automated repository/CI checks from tests that need a real browser, device, public URL and (for authenticated flows) test accounts.

## Current automated checks

- GitHub CI runs TypeScript, ESLint, PWA manifest/icon/cache assertions and the Next.js production build.
- The service worker caches only same-origin versioned static assets and the offline fallback. It does not cache navigation HTML, API routes or Supabase responses.
- The App Router manifest is emitted at `/manifest.webmanifest`; install icons are 192px and 512px.
- The trial migration is source-checked for a three-day end date and matching audit metadata.

## Before public device testing

- [ ] Attach and verify the intended custom domain in Vercel.
- [ ] Confirm the production domain is HTTPS and public customer traffic is not blocked by Vercel SSO / deployment protection.
- [ ] Set `NEXT_PUBLIC_SITE_URL` to the final HTTPS origin before building the production deployment.
- [ ] Confirm Supabase project access and apply reviewed migrations in order; do not treat GitHub migration files as already applied to the live database.
- [ ] Run `supabase/verification/three_day_trial_preflight.sql` before the three-day trial migration. Existing trial subscriptions started at least three days ago will be shortened to an end time in the past and will expire as soon as the migration takes effect. Review this impact before applying.
- [ ] Run `supabase/verification/production_security_checks.sql` after all migrations and investigate every unexpected result.

## Android / Chrome

- [ ] Open the public production origin in current Chrome over HTTPS.
- [ ] Check `/manifest.webmanifest` returns JSON and references the 192px and 512px PNG icons.
- [ ] Check `/sw.js` returns JavaScript with the root service-worker scope permitted.
- [ ] Confirm the install prompt appears only when the browser emits `beforeinstallprompt`; install and launch TapMenu in standalone mode.
- [ ] Confirm an installed app does not show the install banner again.
- [ ] Go offline and navigate to a new page: the offline fallback should appear; live orders and database-backed pages must not pretend to work offline.
- [ ] Return online and verify normal navigation and fresh data recover.

## iPhone / Safari

- [ ] Open the same public HTTPS origin in Safari.
- [ ] Confirm the banner explains Share → Add to Home Screen; iOS does not use Chromium's `beforeinstallprompt` event.
- [ ] Add the app to the Home Screen, launch it, and check standalone display and safe-area spacing.
- [ ] Verify the install suggestion is hidden when already running standalone.

## Restaurant workflow and isolation

- [ ] Sign in as a test owner and verify dashboard, menu, tables, KDS and billing load on a narrow viewport.
- [ ] Create test QR codes and verify a guest can open the correct restaurant menu and table.
- [ ] Place a test order, confirm it appears in Orders and KDS, then complete/cancel it and verify stock behaviour.
- [ ] Sign in to a second test tenant and verify no first-tenant orders, menu, staff, inventory or customer data are visible.
- [ ] Suspend a disposable test tenant and verify new guest orders and operational writes are blocked while billing/support access remains available.
- [ ] Verify payment submission remains pending until a platform admin approves it; no online gateway or automatic paid activation is expected.

## Evidence to record

Record device/browser versions, test date, production commit SHA, domain, pass/fail, and a short note for every failed check. Do not put customer personal data, payment proofs, access tokens or credentials in the test report.
