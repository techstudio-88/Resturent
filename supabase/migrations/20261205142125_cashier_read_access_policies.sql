drop policy if exists orders_cashier_read on public.orders;
create policy orders_cashier_read on public.orders for select to authenticated using (
 exists(select 1 from public.restaurant_members rm where rm.restaurant_id=orders.restaurant_id and rm.user_id=(select auth.uid()) and rm.is_active and rm.role in ('owner','manager','cashier'))
);
drop policy if exists order_items_cashier_read on public.order_items;
create policy order_items_cashier_read on public.order_items for select to authenticated using (
 exists(select 1 from public.restaurant_members rm where rm.restaurant_id=order_items.restaurant_id and rm.user_id=(select auth.uid()) and rm.is_active and rm.role in ('owner','manager','cashier'))
);
drop policy if exists payment_records_cashier_read on public.payment_records;
create policy payment_records_cashier_read on public.payment_records for select to authenticated using (
 exists(select 1 from public.restaurant_members rm where rm.restaurant_id=payment_records.restaurant_id and rm.user_id=(select auth.uid()) and rm.is_active and rm.role in ('owner','manager','cashier'))
);