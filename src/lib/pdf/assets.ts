import templateAsset from "@/assets/ain-templates.pdf.asset.json";
import regularAsset from "@/assets/LiberationSans-Regular.ttf.asset.json";
import boldAsset from "@/assets/LiberationSans-Bold.ttf.asset.json";
import type { PdfAssets } from "./generate";

let cache: Promise<PdfAssets> | null = null;

async function bytes(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) throw new Error("The original letterhead or fonts are unavailable in this project. Re-upload the source PDF and fonts to restore previews and downloads.");
  return new Uint8Array(await res.arrayBuffer());
}

/** Loads the original letterhead template and fonts once per session. */
export function loadPdfAssets(): Promise<PdfAssets> {
  if (!cache) {
    cache = Promise.all([bytes(templateAsset.url), bytes(regularAsset.url), bytes(boldAsset.url)])
      .then(([template, regular, bold]) => ({ template, regular, bold }))
      .catch((e) => {
        cache = null;
        throw e;
      });
  }
  return cache;
}
