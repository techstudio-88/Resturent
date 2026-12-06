alter table public.tables
  add column if not exists service_status text not null default 'ready';

alter table public.tables
  add constraint tables_service_status_check
  check (service_status in ('ready', 'cleaning'));

comment on column public.tables.service_status is
  'Manual floor-service state for an unoccupied table; active order status takes display precedence.';
