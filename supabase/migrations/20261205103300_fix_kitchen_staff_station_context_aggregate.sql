-- Keep station assignment context aggregate queries separate for valid PL/pgSQL execution.
create or replace function public.staff_get_my_kitchen_station_context()
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare rid uuid; role_name text; actor uuid := (select auth.uid()); assigned jsonb; any_assignments boolean;
begin
 select rm.restaurant_id,rm.role into rid,role_name from public.restaurant_members rm
 where rm.user_id=actor and rm.is_active=true order by rm.created_at asc limit 1;
 if rid is null or role_name<>'kitchen' then raise exception 'Kitchen role required'; end if;
 select exists(select 1 from public.kitchen_station_staff where restaurant_id=rid) into any_assignments;
 select coalesce(jsonb_agg(kss.station_id),'[]'::jsonb) into assigned
 from public.kitchen_station_staff kss
 join public.kitchen_stations ks on ks.id=kss.station_id and ks.active=true
 where kss.restaurant_id=rid and kss.user_id=actor;
 return jsonb_build_object('has_assignments',any_assignments,'station_ids',assigned);
end;$function$;
revoke all on function public.staff_get_my_kitchen_station_context() from public,anon;
grant execute on function public.staff_get_my_kitchen_station_context() to authenticated;
