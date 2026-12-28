CREATE TABLE public.cloud_documents (
 id text PRIMARY KEY, owner_id uuid NOT NULL, type text NOT NULL CHECK (type IN ('tax_invoice','delivery_note')),
 serial_number text NOT NULL, customer_name text NOT NULL, document_date date NOT NULL,
 total numeric NOT NULL DEFAULT 0, data jsonb NOT NULL, pdf_settings jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz,
 UNIQUE(type,serial_number)
);
GRANT SELECT ON public.cloud_documents TO authenticated;
GRANT ALL ON public.cloud_documents TO service_role;
ALTER TABLE public.cloud_documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_document_reads ON public.cloud_documents FOR SELECT TO authenticated USING (owner_id=(select auth.uid()));
CREATE INDEX cloud_documents_owner_date ON public.cloud_documents(owner_id,document_date DESC);
CREATE TABLE public.document_serial_registry (
 document_type text NOT NULL CHECK (document_type IN ('tax_invoice','delivery_note')), serial_number text NOT NULL,
 original_document_id text NOT NULL UNIQUE, owner_id uuid NOT NULL, assigned_at timestamptz NOT NULL DEFAULT now(),
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','deleted','voided')),
 PRIMARY KEY(document_type,serial_number)
);
GRANT SELECT ON public.document_serial_registry TO authenticated;
GRANT ALL ON public.document_serial_registry TO service_role;
ALTER TABLE public.document_serial_registry ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_serial_reads ON public.document_serial_registry FOR SELECT TO authenticated USING(owner_id=(select auth.uid()));
CREATE TABLE public.document_sequences (
 document_type text PRIMARY KEY CHECK(document_type IN ('tax_invoice','delivery_note')), next_value numeric NOT NULL DEFAULT 10
);
GRANT ALL ON public.document_sequences TO service_role;
ALTER TABLE public.document_sequences ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.document_number_label(p_type text,p_value numeric) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT (CASE WHEN p_type='tax_invoice' THEN 'INV-AGT-' ELSE 'DN-AGT-' END)||lpad(p_value::text,greatest(5,length(p_value::text)),'0')
$$;
REVOKE ALL ON FUNCTION public.document_number_label(text,numeric) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.next_document_number(p_type text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n numeric;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in to save documents.'; END IF;
 IF p_type NOT IN ('tax_invoice','delivery_note') THEN RAISE EXCEPTION 'Invalid document type.'; END IF;
 SELECT greatest(10,coalesce(max(substring(serial_number from '([0-9]+)$')::numeric)+1,10),coalesce((SELECT next_value FROM public.document_sequences WHERE document_type=p_type),10)) INTO n FROM public.document_serial_registry WHERE document_type=p_type;
 RETURN public.document_number_label(p_type,n);
END $$;
REVOKE ALL ON FUNCTION public.next_document_number(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.next_document_number(text) TO authenticated;
CREATE FUNCTION public.save_cloud_document(p_document jsonb,p_settings jsonb,p_automatic boolean DEFAULT false,p_legacy boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE uid uuid:=auth.uid(); kind text:=p_document->>'type'; docid text:=p_document->>'id'; serial text; n numeric;
 old public.cloud_documents; d jsonb; sub numeric; disc numeric; taxable numeric; vat numeric; grand numeric; created timestamptz;
BEGIN
 IF uid IS NULL THEN RAISE EXCEPTION 'Sign in to save documents.'; END IF;
 IF kind NOT IN ('tax_invoice','delivery_note') OR docid IS NULL OR length(docid)=0 OR length(docid)>100 THEN RAISE EXCEPTION 'Invalid document.'; END IF;
 IF coalesce(trim(p_document#>>'{customer,company_name}'),'')='' THEN RAISE EXCEPTION 'Please enter the customer company name.'; END IF;
 IF jsonb_typeof(p_document->'items') IS DISTINCT FROM 'array' OR jsonb_array_length(p_document->'items')=0 THEN RAISE EXCEPTION 'Add at least one product.'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_document->'items') i WHERE coalesce(trim(i->>'description'),'')='' OR (i->>'quantity')::numeric<=0 OR (i->>'unit_price')::numeric<0 OR i->>'quantity' IS NULL OR i->>'unit_price' IS NULL) THEN RAISE EXCEPTION 'Each product needs a description, positive quantity and nonnegative price.'; END IF;
 IF coalesce((p_document->>'discount')::numeric,0)<0 OR coalesce((p_document->>'vat_rate')::numeric,0)<0 THEN RAISE EXCEPTION 'Discount and VAT cannot be negative.'; END IF;
 IF jsonb_typeof(p_settings) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Company settings are required.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('ain-documents-'||kind));
 SELECT * INTO old FROM public.cloud_documents WHERE id=docid FOR UPDATE;
 IF FOUND THEN
  IF old.owner_id<>uid THEN RAISE EXCEPTION 'This document is not available to your account.'; END IF;
  IF old.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'This document was deleted; its number remains reserved.'; END IF;
  IF old.type<>kind OR upper(trim(p_document->>'number'))<>old.serial_number THEN RAISE EXCEPTION 'The original document number cannot be changed.'; END IF;
  IF p_legacy THEN RETURN old.data||jsonb_build_object('cloud_saved',true,'pdf_settings',old.pdf_settings); END IF;
  serial:=old.serial_number; created:=old.created_at;
 ELSE
  INSERT INTO public.document_sequences(document_type,next_value)
   SELECT kind,greatest(10,coalesce(max(substring(serial_number from '([0-9]+)$')::numeric)+1,10)) FROM public.document_serial_registry WHERE document_type=kind ON CONFLICT DO NOTHING;
  SELECT next_value INTO n FROM public.document_sequences WHERE document_type=kind FOR UPDATE;
  serial:=upper(trim(coalesce(p_document->>'number','')));
  IF p_automatic AND NOT p_legacy THEN serial:=public.document_number_label(kind,n); END IF;
  IF serial='' OR length(serial)>100 THEN RAISE EXCEPTION 'Please enter a valid document number.'; END IF;
  IF NOT p_legacy AND (serial !~ (CASE WHEN kind='tax_invoice' THEN '^INV-AGT-[0-9]{5,}$' ELSE '^DN-AGT-[0-9]{5,}$' END) OR serial<>public.document_number_label(kind,substring(serial from '([0-9]+)$')::numeric)) THEN RAISE EXCEPTION 'Use INV-AGT-00010 or DN-AGT-00010 format with at least five digits.'; END IF;
  IF p_legacy AND serial !~ '^[A-Z0-9][A-Z0-9 /_.-]{0,99}$' THEN RAISE EXCEPTION 'Invalid historical serial number.'; END IF;
  IF EXISTS(SELECT 1 FROM public.document_serial_registry WHERE document_type=kind AND serial_number=serial) THEN RAISE EXCEPTION 'This number has already been used and remains permanently reserved.'; END IF;
  INSERT INTO public.document_serial_registry(document_type,serial_number,original_document_id,owner_id) VALUES(kind,serial,docid,uid);
  UPDATE public.document_sequences SET next_value=greatest(next_value,coalesce(substring(serial from '([0-9]+)$')::numeric+1,next_value)) WHERE document_type=kind;
  created:=CASE WHEN p_legacy THEN coalesce((p_document->>'created_at')::timestamptz,now()) ELSE now() END;
 END IF;
 SELECT round(coalesce(sum(round((i->>'quantity')::numeric*(i->>'unit_price')::numeric,2)),0),2) INTO sub FROM jsonb_array_elements(p_document->'items') i;
 disc:=round(least(greatest(coalesce((p_document->>'discount')::numeric,0),0),sub),2); taxable:=round(sub-disc,2);
 vat:=CASE WHEN coalesce((p_document->>'vat_enabled')::boolean,false) THEN round(taxable*coalesce((p_document->>'vat_rate')::numeric,0)/100,2) ELSE 0 END; grand:=round(taxable+vat,2);
 d:=(p_document-'pdf_settings'-'cloud_saved'-'automatic_number')||jsonb_build_object('number',serial,'created_at',created,'updated_at',now(),'totals',jsonb_build_object('subtotal',sub,'discount',disc,'taxable',taxable,'vat',vat,'total',grand));
 INSERT INTO public.cloud_documents(id,owner_id,type,serial_number,customer_name,document_date,total,data,pdf_settings,created_at)
 VALUES(docid,uid,kind,serial,trim(p_document#>>'{customer,company_name}'),(p_document->>'date')::date,grand,d,p_settings,created)
 ON CONFLICT(id) DO UPDATE SET customer_name=excluded.customer_name,document_date=excluded.document_date,total=excluded.total,data=excluded.data,pdf_settings=excluded.pdf_settings,updated_at=now();
 RETURN d||jsonb_build_object('cloud_saved',true,'pdf_settings',p_settings,'automatic_number',false);
END $$;
REVOKE ALL ON FUNCTION public.save_cloud_document(jsonb,jsonb,boolean,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_cloud_document(jsonb,jsonb,boolean,boolean) TO authenticated;
CREATE FUNCTION public.migrate_local_documents(p_documents jsonb,p_settings jsonb) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE d jsonb; c integer:=0;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in before copying local documents.'; END IF;
 IF jsonb_typeof(p_documents) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid document backup.'; END IF;
 -- Always take both locks in this order, including concurrent migrations.
 PERFORM pg_advisory_xact_lock(hashtext('ain-documents-delivery_note'));
 PERFORM pg_advisory_xact_lock(hashtext('ain-documents-tax_invoice'));
 FOR d IN SELECT value FROM jsonb_array_elements(p_documents) LOOP
  PERFORM public.save_cloud_document(d,p_settings,false,true); c:=c+1;
 END LOOP;
 RETURN c;
END $$;
REVOKE ALL ON FUNCTION public.migrate_local_documents(jsonb,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.migrate_local_documents(jsonb,jsonb) TO authenticated;
CREATE FUNCTION public.delete_cloud_document(p_id text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE d public.cloud_documents;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in to delete documents.'; END IF;
 SELECT * INTO d FROM public.cloud_documents WHERE id=p_id AND owner_id=auth.uid();
 IF NOT FOUND THEN RAISE EXCEPTION 'Document not found.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('ain-documents-'||d.type));
 UPDATE public.cloud_documents SET deleted_at=now(),updated_at=now() WHERE id=p_id AND owner_id=auth.uid();
 UPDATE public.document_serial_registry SET status='deleted' WHERE original_document_id=p_id AND owner_id=auth.uid();
END $$;
REVOKE ALL ON FUNCTION public.delete_cloud_document(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.delete_cloud_document(text) TO authenticated;