-- QR ordering and guest order tracking must work for both anonymous and signed-in browsers.
-- These SECURITY DEFINER RPCs are intentionally public guest endpoints; each validates
-- an active table or an unguessable order public_token and returns only guest-facing data.
grant execute on function public.resolve_public_table(text,text,text) to authenticated;
grant execute on function public.place_guest_order(text,text,jsonb,text,text,text,text,text) to authenticated;
grant execute on function public.get_guest_order_status(text) to authenticated;
grant execute on function public.submit_guest_feedback(text,integer,text) to authenticated;
