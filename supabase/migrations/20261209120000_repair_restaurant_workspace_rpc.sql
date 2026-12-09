-- Restore the public onboarding RPC entry point and refresh PostgREST's schema cache.
-- The private implementation contains the tenant-creation authorization and 3-day trial logic.
do $$
begin
  if to_regprocedure('tapmenu_private.create_restaurant_workspace(text)') is null then
    raise exception 'The private restaurant workspace implementation is missing. Apply the tenant onboarding migrations first.';
  end if;
end
$$;

create or replace function public.create_restaurant_workspace(p_name text)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select tapmenu_private.create_restaurant_workspace(p_name);
$$;

revoke all on function public.create_restaurant_workspace(text) from public, anon;
grant usage on schema tapmenu_private to authenticated;
grant execute on function tapmenu_private.create_restaurant_workspace(text) to authenticated;
grant execute on function public.create_restaurant_workspace(text) to authenticated;

notify pgrst, 'reload schema';
