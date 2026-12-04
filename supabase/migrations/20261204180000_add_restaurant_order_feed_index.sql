-- Speed up tenant-scoped order feeds that sort by newest first.
-- Covers Orders, Dining Floor and other restaurant order-history views.
create index if not exists orders_rest_created_idx
  on public.orders (restaurant_id, created_at desc);
