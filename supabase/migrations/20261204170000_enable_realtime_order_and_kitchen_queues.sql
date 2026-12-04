-- Enable tenant-scoped Supabase Realtime for live order and kitchen queues.
-- RLS remains the authorization boundary for authenticated subscribers.
do $$
declare
  target_table text;
begin
  foreach target_table in array array['orders','order_items','kitchen_order_items'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = target_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', target_table);
    end if;
  end loop;
end;
$$;

alter table public.orders replica identity full;
alter table public.order_items replica identity full;
alter table public.kitchen_order_items replica identity full;
