import { PageHeader } from "@/components/app/PageHeader";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { DocumentsTable } from "@/components/app/DocumentsTable";
import { useDocuments } from "@/lib/queries";
import { DOC_LABEL, DOC_TYPES, type DocType } from "@/lib/types";

export const Route = createFileRoute("/documents/")({
  ssr: false,
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "All Documents — AIN General Trading LLC" },
      { name: "description", content: "Search and manage saved quotations, delivery notes and tax invoices." },
      { property: "og:title", content: "All Documents — AIN General Trading LLC" },
      { property: "og:description", content: "Saved quotations, delivery notes and tax invoices." },
    ],
  }),
  component: DocumentsPage,
});

function DocumentsPage() {
  const { data: docs = [] } = useDocuments();
  const [q, setQ] = useState("");
  const [type, setType] = useState<DocType | "all">("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return docs.filter(
      (d) =>
        (type === "all" || d.type === type) &&
        (!s || d.number.toLowerCase().includes(s) || d.customer.company_name.toLowerCase().includes(s)) &&
        (!from || d.date >= from) &&
        (!to || d.date <= to),
    );
  }, [docs, q, type, from, to]);
  return (
    <div className="mx-auto max-w-7xl space-y-4 px-3 py-6 sm:px-6">
      <PageHeader eyebrow="Manage" title="All Documents" description="Search, filter, open and download every document you created." />
      <div className="grid gap-2 sm:grid-cols-4">
        <Input placeholder="Search customer or number" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="h-9 rounded-md border border-input bg-background px-2 text-sm shadow-sm" value={type} onChange={(e) => setType(e.target.value as DocType | "all")} aria-label="Document type">
          <option value="all">All types</option>
          {DOC_TYPES.map((t) => <option key={t} value={t}>{DOC_LABEL[t]}</option>)}
        </select>
        <Input type="date" aria-label="From date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Input type="date" aria-label="To date" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      <section className="overflow-hidden rounded-xl border bg-card shadow-card">
        <DocumentsTable docs={list} empty="No matching documents." />
      </section>
    </div>
  );
}
