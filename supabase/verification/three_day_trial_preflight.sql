-- Read-only preflight for 20261204242000_standardize_three_day_trial.sql.
-- Run this first in the Supabase SQL Editor. No rows are changed.
-- Existing trials whose start is already 3+ days old will expire immediately
-- when the migration is applied; review the counts before proceeding.

select
  count(*) as currently_trialing,
  count(*) filter (
    where starts_at is not null and starts_at + interval '3 days' <= now()
  ) as would_expire_immediately,
  count(*) filter (
    where starts_at is not null
      and (current_period_end is null or current_period_end > starts_at + interval '3 days')
  ) as end_dates_that_will_be_shortened,
  count(*) filter (where starts_at is null) as missing_start_dates
from public.subscriptions
where status = 'trialing';

select id, code, name, description, is_active
from public.subscription_plans
where code = 'trial'
order by created_at;

-- Post-migration verification (run after the migration):
select count(*) as trial_rows_over_three_day_limit
from public.subscriptions
where status = 'trialing'
  and starts_at is not null
  and current_period_end > starts_at + interval '3 days';
