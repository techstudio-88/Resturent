# TapMenu — Restaurant OS

TapMenu is a multi-tenant restaurant operations SaaS built with Next.js App Router, React, TypeScript and Supabase.

## Product areas

- Restaurant workspace dashboard, menu catalogue, table QR ordering and guest order tracking
- Live order desk, kitchen display, floor/table management and thermal tickets
- Inventory ledger with recipe-based stock consumption and cancellation restoration
- Customers, feedback analytics, team access, branches and reporting
- SaaS onboarding with a 3-day trial, plan catalogue and subscription billing
- Super Admin control centre for tenants, subscriptions, manual payment review, support, plans and audit events

## Technology

- Next.js App Router / React / TypeScript
- Supabase Auth, Postgres, Row Level Security, Storage and Realtime
- Tailwind CSS v4 tooling and custom responsive UI
- GitHub Actions: dependency install, TypeScript check and Next.js production build

## Local setup

1. Use Node.js 22.
2. Run `npm install`.
3. Copy `.env.example` to `.env.local`.
4. Configure `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
5. Optionally set `NEXT_PUBLIC_SITE_URL` to the real canonical HTTPS origin.
6. Run `npm run dev`.

Never expose a Supabase service-role key through a `NEXT_PUBLIC_*` variable or commit secrets to Git.

## SaaS billing model

TapMenu currently uses manual UPI/QR payment verification. Restaurant owners submit a UTR/reference and optional proof; a platform administrator reviews it before a paid subscription is activated. There is no automatic card/UPI gateway in this build.

## Database migrations

Migration files live in `supabase/migrations`. The Supabase project already contains pre-existing operational schema and functions, so do not blindly reset the production database or assume the repository contains the entire database history.

Before applying a migration:
1. Check whether it is already applied in the target project.
2. Confirm that its prerequisite tables/functions exist.
3. Apply it to a development/staging database first.
4. Run the read-only checks in `supabase/verification/production_security_checks.sql`.
5. Verify the app flows and GitHub Actions after applying.

Recent platform-control migrations requiring explicit live-project verification are:
- `20261204230000_audited_owner_team_access_updates.sql`
- `20261204231000_restaurant_team_audit_history.sql`
- `20261204232000_platform_restaurant_status_controls.sql`
- `20261204233000_platform_admin_access_management.sql`
- `20261204234000_enforce_suspended_tenant_order_gate.sql`
- `20261204235000_serialize_platform_admin_access_changes.sql`

Do not mark these as production-applied until they appear in the target project's migration history and the verification queries pass.

## Production launch gates

- [ ] Confirm all required migrations are applied to the intended Supabase project.
- [ ] Verify RLS is enabled and policies are tenant-scoped for every tenant-owned table.
- [ ] Verify SECURITY DEFINER functions have a fixed safe search path, explicit authorization checks, and least-privilege EXECUTE grants.
- [ ] Verify tenant suspension blocks new order inserts at the database boundary and suspended owners are routed to billing/support.
- [ ] Verify platform admin grant/revoke works only for verified, enabled accounts and cannot remove the final admin.
- [ ] Verify payment-proof Storage bucket is private and signed URLs are short-lived.
- [ ] Verify tenant isolation with at least two independent test workspaces and negative cross-tenant tests.
- [ ] Run type-check, production build, end-to-end tests and mobile/browser checks.
- [ ] Configure production environment variables, domain, monitoring, backups and restore procedure.
- [ ] Confirm the actual production deployment and smoke-test it.

A green GitHub Actions build is not a substitute for database migration, authorization, RLS, integration or deployment verification.


## PWA and customer distribution

- TapMenu is one responsive PWA; Play Store is not required for initial rollout. Owners/staff install it from supported browsers; guests scan table QR codes and need no account or installation.
- The service worker caches only versioned static assets and the offline information page. It never caches authenticated HTML, API responses, orders, customer data or Supabase traffic. Live operations still need internet.
- iOS users use Safari Share → Add to Home Screen. Chromium browsers can show the install prompt when browser criteria are met.
- Vercel should use the repository root, Next.js framework preset and Node.js 22.x to match CI. Set NEXT_PUBLIC_SITE_URL only after the real HTTPS domain is attached.
- Add the chosen domain in Vercel Project Settings → Domains and follow the exact DNS records Vercel displays. Do not guess DNS values. Verify HTTPS and a production deployment before sharing /signup.
- Restaurant QR menu links are tenant-specific and generated inside each workspace.

## Trial policy

- New verified restaurant workspaces receive a 3-day trial; existing trialing subscriptions are capped at three days from starts_at by the trial migration.
- Trials never silently convert to paid. Owners submit UPI/QR payment proof and an administrator approves it before paid access activates.
