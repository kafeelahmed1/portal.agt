CREATE TABLE public.profit_loss_records (
 id text PRIMARY KEY,
 customer_name text NOT NULL CHECK (length(trim(customer_name)) > 0),
 invoice_number text NOT NULL CHECK (length(trim(invoice_number)) > 0),
 po_number text NOT NULL DEFAULT '',
 invoice_date date NOT NULL,
 invoice_amount numeric NOT NULL CHECK (invoice_amount >= 0),
 costs numeric[] NOT NULL CHECK (cardinality(costs) >= 3 AND 0 <= ALL(costs)),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 deleted_at timestamptz
);
GRANT SELECT, INSERT, UPDATE ON public.profit_loss_records TO authenticated;
GRANT ALL ON public.profit_loss_records TO service_role;
ALTER TABLE public.profit_loss_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY approved_member_financial_reads ON public.profit_loss_records FOR SELECT TO authenticated USING (public.is_approved_member((SELECT auth.uid())));
CREATE POLICY approved_member_financial_inserts ON public.profit_loss_records FOR INSERT TO authenticated WITH CHECK (public.is_approved_member((SELECT auth.uid())) AND deleted_at IS NULL);
CREATE POLICY approved_member_financial_updates ON public.profit_loss_records FOR UPDATE TO authenticated USING (public.is_approved_member((SELECT auth.uid())) AND deleted_at IS NULL) WITH CHECK (public.is_approved_member((SELECT auth.uid())));
CREATE INDEX profit_loss_records_invoice_date_idx ON public.profit_loss_records (invoice_date DESC, id);
