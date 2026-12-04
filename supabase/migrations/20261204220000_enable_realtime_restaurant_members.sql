-- Enable tenant-scoped realtime updates for the team directory.
-- RLS policies remain responsible for restricting visible memberships.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'restaurant_members'
  ) then
    alter publication supabase_realtime add table public.restaurant_members;
  end if;
end;
$$;

alter table public.restaurant_members replica identity full;
