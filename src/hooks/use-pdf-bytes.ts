import { useEffect, useState } from "react";
import type { DocumentRecord, Settings } from "@/lib/types";
import { buildPdf } from "@/lib/pdf";

/** Regenerates the PDF shortly after the document stops changing. */
export function usePdfBytes(doc: DocumentRecord | null, settings: Settings | undefined, delay = 350) {
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!doc || !settings) return;
    let cancelled = false;
    setBusy(true);
    const t = setTimeout(async () => {
      try {
        const b = await buildPdf(doc, settings);
        if (!cancelled) {
          setBytes(b);
          setError(null);
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelled) setBusy(false);
      }
    }, delay);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [doc, settings, delay]);

  return { bytes, busy, error };
}
