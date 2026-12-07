-- Android notifications are untrusted signals, never proof of a settled payment.
-- Remove the old service-role RPC that could activate a subscription from a phone alert.
drop function if exists public.platform_apply_notification_provisional_access(uuid);
