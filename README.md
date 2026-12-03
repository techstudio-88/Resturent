# TapMenu — Restaurant OS

A fresh Next.js frontend for the TapMenu restaurant platform. The Supabase project already contains the operational backend; this repository is a clean UI rebuild that integrates with it without recreating or altering database objects.

## Stack
- Next.js App Router + React + TypeScript
- Tailwind CSS v4 (base tooling) + custom responsive design system
- Framer Motion + Lucide icons
- Supabase JS client with generated database types

## Setup
1. Install Node.js 20.9+.
2. Run `npm install`.
3. Copy `.env.example` to `.env.local`.
4. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from the TapMenu Supabase project.
5. Run `npm run dev`.

Never add a Supabase service-role key to browser-exposed environment variables. Only the publishable key belongs in `NEXT_PUBLIC_*`.

## Current state
The first commit establishes the visual dashboard shell and typed Supabase client. Dashboard figures and order rows are design preview data, not live database results yet. Authentication, restaurant context, and live operational data are the next integration steps.
