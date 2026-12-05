drop policy if exists kitchen_stations_member_read on public.kitchen_stations;
create policy kitchen_stations_member_read on public.kitchen_stations
for select to authenticated
using (
 tapmenu_private.is_restaurant_member(restaurant_id)
 and tapmenu_private.can_read_kitchen_station(restaurant_id,id)
);
