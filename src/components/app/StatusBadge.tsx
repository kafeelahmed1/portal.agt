import { Badge } from "@/components/ui/badge";
import type { DocStatus } from "@/lib/types";

export function StatusBadge({ status }: { status: DocStatus }) {
  return status === "issued" ? (
    <Badge className="gap-1.5 border-transparent bg-success/15 text-success hover:bg-success/15"><span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden />Issued</Badge>
  ) : (
    <Badge variant="outline" className="gap-1.5 text-muted-foreground"><span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/60" aria-hidden />Draft</Badge>
  );
}
