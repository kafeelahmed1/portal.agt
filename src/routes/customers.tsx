import { PageHeader } from "@/components/app/PageHeader";
import { createFileRoute } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { useCustomers, useDeleteCustomer } from "@/lib/queries";

export const Route = createFileRoute("/customers")({
  ssr: false,
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "Customers — AIN General Trading LLC" },
      { name: "description", content: "Saved customers for quotations, delivery notes and invoices." },
      { property: "og:title", content: "Customers — AIN General Trading LLC" },
      { property: "og:description", content: "Saved customer list." },
    ],
  }),
  component: CustomersPage,
});

function CustomersPage() {
  const { data: customers = [] } = useCustomers();
  const del = useDeleteCustomer();
  return (
    <div className="mx-auto max-w-5xl space-y-4 px-3 py-6 sm:px-6">
      <PageHeader eyebrow="Manage" title="Customers" description="Customers are added automatically when you save a document." />
      <div className="divide-y overflow-hidden rounded-xl border bg-card shadow-card">
        {customers.length === 0 && <p className="p-6 text-sm text-muted-foreground">No customers yet.</p>}
        {customers.map((c) => (
          <div key={c.id} className="flex items-center justify-between gap-3 p-3 text-sm transition-colors hover:bg-surface">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-semibold text-primary" aria-hidden>
                {c.company_name.trim().charAt(0).toUpperCase() || "?"}
              </span>
              <div className="min-w-0">
              <p className="font-medium">{c.company_name}</p>
              <p className="truncate text-muted-foreground">{[c.contact_person, c.phone, c.email, c.trn && `TRN ${c.trn}`].filter(Boolean).join(" · ")}</p>
              </div>
            </div>
            <Button variant="ghost" size="sm" className="text-destructive" onClick={() => confirm(`Delete ${c.company_name}?`) && del.mutate(c.id)}>Delete</Button>
          </div>
        ))}
      </div>
    </div>
  );
}
