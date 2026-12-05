-- Daily subscription lifecycle reminders for restaurant owners.
-- pg_cron runs at 03:00 UTC (08:30 IST). Notifications use the existing
-- realtime + web-push delivery pipeline and are idempotent per lifecycle event.

create extension if not exists pg_cron with schema pg_catalog;

create or replace function tapmenu_private.emit_subscription_lifecycle_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  inserted_count integer := 0;
  item record;
  reminder record;
  notification_type text;
  notification_title text;
  notification_body text;
begin
  for item in
    select r.id as restaurant_id,
           r.primary_owner_user_id as owner_user_id,
           r.name as restaurant_name,
           s.current_period_end,
           sp.name as plan_name
    from public.restaurants r
    join lateral (
      select s1.plan_id, s1.status, s1.current_period_end
      from public.subscriptions s1
      where s1.restaurant_id = r.id
      order by s1.starts_at desc, s1.created_at desc
      limit 1
    ) s on true
    left join public.subscription_plans sp on sp.id = s.plan_id
    where r.status = 'active'
      and r.primary_owner_user_id is not null
      and s.status in ('active','trialing')
      and s.current_period_end is not null
  loop
    for reminder in
      select * from (values
        (7, 'subscription_reminder_7d'::text, 'Subscription expires in 7 days'::text),
        (3, 'subscription_reminder_3d'::text, 'Subscription expires in 3 days'::text),
        (1, 'subscription_reminder_1d'::text, 'Subscription expires tomorrow'::text),
        (0, 'subscription_expired'::text, 'Subscription period ended today'::text)
      ) as v(days_left, event_type, event_title)
    loop
      if item.current_period_end::date = (now() + make_interval(days => reminder.days_left))::date then
        notification_type := reminder.event_type;
        notification_title := reminder.event_title;
        notification_body := item.restaurant_name || ' · ' || coalesce(item.plan_name,'TapMenu plan') ||
          case when reminder.days_left = 0
            then ' has reached its end date. You have a 3-day grace period to renew.'
            else ' · renew before ' || to_char(item.current_period_end, 'DD Mon YYYY') || ' to avoid interruption.'
          end;

        if not exists (
          select 1 from public.notifications n
          where n.restaurant_id = item.restaurant_id
            and n.target_type = 'owner'
            and n.target_id = item.owner_user_id
            and n.type = notification_type
            and n.created_at >= date_trunc('day', now())
        ) then
          insert into public.notifications(restaurant_id,target_type,target_id,type,title,body)
          values(item.restaurant_id,'owner',item.owner_user_id,notification_type,notification_title,notification_body);
          inserted_count := inserted_count + 1;
        end if;
      end if;
    end loop;

    if item.current_period_end + interval '3 days' <= now()
       and not exists (
         select 1 from public.notifications n
         where n.restaurant_id = item.restaurant_id
           and n.target_type = 'owner'
           and n.target_id = item.owner_user_id
           and n.type = 'subscription_read_only_started'
           and n.created_at >= item.current_period_end + interval '3 days'
       ) then
      insert into public.notifications(restaurant_id,target_type,target_id,type,title,body)
      values(
        item.restaurant_id,
        'owner',
        item.owner_user_id,
        'subscription_read_only_started',
        'Workspace is now read-only',
        item.restaurant_name || ' · Your 3-day grace period has ended. Renew your subscription to restore workspace changes. Billing and existing data remain available.'
      );
      inserted_count := inserted_count + 1;
    end if;
  end loop;
  return inserted_count;
end;
$$;

revoke all on function tapmenu_private.emit_subscription_lifecycle_reminders() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'tapmenu-subscription-lifecycle-reminders') then
    perform cron.unschedule('tapmenu-subscription-lifecycle-reminders');
  end if;
  perform cron.schedule(
    'tapmenu-subscription-lifecycle-reminders',
    '0 3 * * *',
    $job$select tapmenu_private.emit_subscription_lifecycle_reminders();$job$
  );
end;
$$;
