import type { DocumentRecord, Settings } from "../types";
import { DOC_LABEL } from "../types";
import { loadPdfAssets } from "./assets";

export async function buildPdf(doc: DocumentRecord, settings: Settings): Promise<Uint8Array> {
  try {
    const [{ generateDocumentPdf }, assets] = await Promise.all([import("./generate"), loadPdfAssets()]);
    return generateDocumentPdf(doc, settings, assets);
  } catch {
    const { generateFallbackPdf } = await import("./generate");
    return generateFallbackPdf(doc, settings);
  }
}

export function pdfFileName(doc: DocumentRecord): string {
  const who = doc.customer.company_name.trim();
  const base = `${DOC_LABEL[doc.type]} ${doc.number}${who ? ` - ${who}` : ""}`;
  return `${base.replace(/[\\/:*?"<>|]+/g, "-").slice(0, 120)}.pdf`;
}

export function downloadBytes(bytes: Uint8Array, filename: string) {
  const blob = new Blob([bytes as BlobPart], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export async function downloadDocumentPdf(doc: DocumentRecord, settings: Settings) {
  const bytes = await buildPdf(doc, settings);
  downloadBytes(bytes, pdfFileName(doc));
}

export async function printDocumentPdf(doc: DocumentRecord, settings: Settings) {
  const popup = window.open('', '_blank');
  if (!popup) throw new Error('Allow pop-ups to print this document.');
  popup.opener = null;
  try {
    const [bytes, { printPdfBytes }] = await Promise.all([buildPdf(doc, settings), import('./print')]);
    await printPdfBytes(bytes, popup);
  } catch (error) { popup.close(); throw error; }
}
