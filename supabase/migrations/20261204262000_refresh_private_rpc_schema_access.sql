-- Ensure authenticated callers can resolve the narrowly granted private RPCs
-- invoked by public SECURITY INVOKER wrappers. EXECUTE remains function-scoped.
grant usage on schema tapmenu_private to authenticated;

-- Refresh PostgREST after the related staff, platform-admin and payment RPC migrations.
notify pgrst, 'reload schema';
