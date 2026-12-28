import templateUrl from "@/assets/ain-templates-local.pdf";
import regularAsset from "@/assets/LiberationSans-Regular.ttf.asset.json";
import boldAsset from "@/assets/LiberationSans-Bold.ttf.asset.json";
import type { PdfAssets } from "./generate";

let cache: Promise<PdfAssets> | null = null;

async function bytes(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`PDF asset unavailable: ${url}`);
  return new Uint8Array(await res.arrayBuffer());
}

async function optionalBytes(url: string): Promise<Uint8Array> {
  try {
    return await bytes(url);
  } catch {
    return new Uint8Array();
  }
}

/** Loads the original letterhead template and fonts once per session. */
export function loadPdfAssets(): Promise<PdfAssets> {
  if (!cache) {
    cache = Promise.all([
      bytes(templateUrl),
      optionalBytes(regularAsset.url),
      optionalBytes(boldAsset.url),
    ])
      .then(([template, regular, bold]) => ({ template, regular, bold }))
      .catch((e) => {
        cache = null;
        throw e;
      });
  }
  return cache;
}
