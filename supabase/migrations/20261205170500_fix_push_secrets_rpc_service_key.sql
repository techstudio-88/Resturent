-- Supabase server-side secret keys are scoped by PostgREST grants. Rely on the
-- function EXECUTE ACL rather than a legacy JWT claim that is absent for sb_secret keys.
create or replace function public.tapmenu_get_push_secrets()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_result jsonb;
begin
  select jsonb_object_agg(name, decrypted_secret) into v_result
  from vault.decrypted_secrets
  where name in ('tapmenu_vapid_private_key','tapmenu_vapid_public_key','tapmenu_vapid_subject','tapmenu_push_hook_secret');
  return coalesce(v_result, '{}'::jsonb);
end;
$$;
revoke all on function public.tapmenu_get_push_secrets() from public, anon, authenticated;
grant execute on function public.tapmenu_get_push_secrets() to service_role;
