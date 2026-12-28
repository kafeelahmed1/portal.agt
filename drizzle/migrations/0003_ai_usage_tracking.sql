CREATE TABLE public.ai_usage_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 created_at timestamptz NOT NULL DEFAULT now(),
 user_id uuid,
 feature text NOT NULL DEFAULT 'po_extraction',
 model text NOT NULL DEFAULT '',
 file_name text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'success',
 prompt_tokens integer NOT NULL DEFAULT 0,
 cached_tokens integer NOT NULL DEFAULT 0,
 completion_tokens integer NOT NULL DEFAULT 0,
 credits numeric(12,6) NOT NULL DEFAULT 0
);
GRANT ALL ON public.ai_usage_events TO service_role;
ALTER TABLE public.ai_usage_events ENABLE ROW LEVEL SECURITY;
CREATE INDEX ai_usage_events_created_at_idx ON public.ai_usage_events(created_at DESC);

CREATE FUNCTION public.owner_usage_summary() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE month_start timestamptz := date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
 day_start timestamptz := date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
BEGIN
 IF NOT public.has_role(auth.uid(), 'owner') THEN RAISE EXCEPTION 'Only the owner can view usage.'; END IF;
 RETURN jsonb_build_object(
  'generated_at', now(),
  'month_start', month_start,
  'ai_month', (SELECT jsonb_build_object('count', count(*), 'credits', coalesce(sum(credits),0), 'prompt_tokens', coalesce(sum(prompt_tokens),0), 'completion_tokens', coalesce(sum(completion_tokens),0)) FROM public.ai_usage_events WHERE created_at >= month_start),
  'ai_today', (SELECT jsonb_build_object('count', count(*), 'credits', coalesce(sum(credits),0)) FROM public.ai_usage_events WHERE created_at >= day_start),
  'ai_all', (SELECT jsonb_build_object('count', count(*), 'credits', coalesce(sum(credits),0)) FROM public.ai_usage_events),
  'db_bytes', pg_database_size(current_database()),
  'tables', jsonb_build_object(
   'documents', (SELECT count(*) FROM public.cloud_documents WHERE deleted_at IS NULL),
   'invoices', (SELECT count(*) FROM public.cloud_documents WHERE deleted_at IS NULL AND type = 'tax_invoice'),
   'delivery_notes', (SELECT count(*) FROM public.cloud_documents WHERE deleted_at IS NULL AND type = 'delivery_note'),
   'deleted_documents', (SELECT count(*) FROM public.cloud_documents WHERE deleted_at IS NOT NULL),
   'members', (SELECT count(*) FROM public.workspace_members),
   'ai_events', (SELECT count(*) FROM public.ai_usage_events)),
  'documents_bytes', pg_total_relation_size('public.cloud_documents')
 );
END $$;
REVOKE ALL ON FUNCTION public.owner_usage_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_usage_summary() TO authenticated;

CREATE FUNCTION public.owner_list_ai_usage(p_limit integer DEFAULT 50)
RETURNS TABLE(id uuid, created_at timestamptz, email text, file_name text, model text, status text, prompt_tokens integer, completion_tokens integer, credits numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF NOT public.has_role(auth.uid(), 'owner') THEN RAISE EXCEPTION 'Only the owner can view usage.'; END IF;
 RETURN QUERY SELECT e.id, e.created_at, coalesce(m.email, ''), e.file_name, e.model, e.status, e.prompt_tokens, e.completion_tokens, e.credits
  FROM public.ai_usage_events e LEFT JOIN public.workspace_members m ON m.user_id = e.user_id
  ORDER BY e.created_at DESC LIMIT least(greatest(coalesce(p_limit, 50), 1), 200);
END $$;
REVOKE ALL ON FUNCTION public.owner_list_ai_usage(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_list_ai_usage(integer) TO authenticated;