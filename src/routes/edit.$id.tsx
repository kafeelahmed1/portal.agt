import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { DocumentEditor } from "@/components/app/DocumentEditor";
import { useSettings } from "@/lib/queries";
import { getDocument } from "@/lib/store";

export const Route = createFileRoute("/edit/$id")({
  ssr: false,
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "Edit document — AIN General Trading LLC" },
      { name: "description", content: "Edit a saved quotation, delivery note or tax invoice." },
      { property: "og:title", content: "Edit document — AIN General Trading LLC" },
      { property: "og:description", content: "Edit a saved document with live PDF preview." },
    ],
  }),
  component: EditPage,
});

function EditPage() {
  const { id } = Route.useParams();
  const { data: settings } = useSettings();
  const q = useQuery({ queryKey: ["document", id], queryFn: () => getDocument(id), staleTime: Infinity, gcTime: 0 });
  if (!settings || q.isLoading) return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  if (!q.data)
    return (
      <div className="p-6 text-sm">
        This document was not found. <Link to="/documents" className="text-primary underline">Back to documents</Link>
      </div>
    );
  return <DocumentEditor key={q.data.id} initial={q.data} settings={q.data.pdf_settings ?? settings} isNew={false} autoNumber={null} />;
}
