DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'customer_feedback'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.customer_feedback;
  END IF;
END
$$;

ALTER TABLE public.customer_feedback REPLICA IDENTITY FULL;
