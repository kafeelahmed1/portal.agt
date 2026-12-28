CREATE FUNCTION public.list_public_document_history(p_offset integer DEFAULT 0)
RETURNS TABLE(document_type text,serial_number text,document_date date)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public
AS $$
 SELECT d.type,d.serial_number,d.document_date
 FROM public.cloud_documents d
 WHERE d.deleted_at IS NULL
 ORDER BY d.type,d.serial_number
 LIMIT 500 OFFSET greatest(0,coalesce(p_offset,0))
$$;
REVOKE ALL ON FUNCTION public.list_public_document_history(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_public_document_history(integer) TO anon,authenticated;
COMMENT ON FUNCTION public.list_public_document_history(integer) IS 'Public read-only projection: active serial numbers, document types and dates only. Private tables retain owner RLS and no anonymous grants.';