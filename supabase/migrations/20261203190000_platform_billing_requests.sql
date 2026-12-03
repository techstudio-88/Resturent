-- Allow the TapMenu platform team to review and respond to tenant billing requests.
drop policy if exists support_requests_platform_admin_read on public.support_requests;
create policy support_requests_platform_admin_read on public.support_requests
for select to authenticated using (tapmenu_private.is_platform_admin());
drop policy if exists support_requests_platform_admin_update on public.support_requests;
create policy support_requests_platform_admin_update on public.support_requests
for update to authenticated using (tapmenu_private.is_platform_admin())
with check (tapmenu_private.is_platform_admin());
