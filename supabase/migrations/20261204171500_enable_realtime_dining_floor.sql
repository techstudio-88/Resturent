-- Add dining-floor tables to the tenant-scoped realtime publication.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname='supabase_realtime' and schemaname='public' and tablename='tables'
  ) then
    alter publication supabase_realtime add table public.tables;
  end if;
end;
$$;
alter table public.tables replica identity full;
