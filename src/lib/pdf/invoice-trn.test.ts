import { execFileSync } from "node:child_process";
import { describe, it, expect } from "vitest";
import { generateDocumentPdf } from "./generate";
import { blankDocument, DEFAULT_SETTINGS } from "../defaults";
import type { DocumentRecord, Settings } from "../types";
import templateAsset from "@/assets/ain-templates.pdf.asset.json";
import regularAsset from "@/assets/LiberationSans-Regular.ttf.asset.json";
import boldAsset from "@/assets/LiberationSans-Bold.ttf.asset.json";

const BASE = "http://localhost:8080";
const URLS = {
  template: templateAsset.url,
  regular: regularAsset.url,
  bold: boldAsset.url,
};

async function bytes(url: string) {
  const res = await fetch(BASE + url);
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

async function build(doc: DocumentRecord, settings: Settings) {
  const [template, regular, bold] = await Promise.all([bytes(URLS.template), bytes(URLS.regular), bytes(URLS.bold)]);
  return generateDocumentPdf(doc, settings, { template, regular, bold });
}

function pdfText(bytes: Uint8Array): string {
  return execFileSync("pdftotext", ["-layout", "-enc", "UTF-8", "-", "-"], {
    input: Buffer.from(bytes),
    encoding: "utf8",
  });
}

const OUR_TRN = "105587507200003";
const settings: Settings = { ...DEFAULT_SETTINGS, our_trn: OUR_TRN };

function doc(type: DocumentRecord["type"]): DocumentRecord {
  const base = blankDocument(type, settings);
  return {
    ...base,
    number: "INV-AGT-00006-2026",
    date: "2026-11-16",
    reference: "PO6221-0010078",
    project_id: "727249",
    due_date: "2026-11-30",
    payment_terms: "Bank transfer within 7 days",
    customer: { ...base.customer, company_name: "AG ENGINEERING AND POWER CONTRACTING L.L.C.", trn: "100512657600003" },
    items: [{ id: "i1", description: "Supply of electrical materials", details: "", quantity: 2, unit: "Nos.", unit_price: 1500 }],
  };
}

// Needs the dev server (letterhead + fonts come from the asset CDN) and poppler's pdftotext.
let ready = false;
try {
  const res = await fetch(BASE + URLS.template);
  execFileSync("pdftotext", ["-v"], { stdio: "ignore" });
  ready = res.ok;
} catch {
  ready = false;
}

function pageText(bytes: Uint8Array, n: number): string {
  return execFileSync("pdftotext", ["-f", String(n), "-l", String(n), "-layout", "-enc", "UTF-8", "-", "-"], {
    input: Buffer.from(bytes),
    encoding: "utf8",
  });
}

/** Share of non-white pixels in a top band of page n (grayscale render). */
function inkInTopBand(bytes: Uint8Array, n: number, bandPt: number): number {
  const dpi = 20;
  const pgm = execFileSync("pdftoppm", ["-f", String(n), "-l", String(n), "-r", String(dpi), "-gray", "-singlefile", "-"], {
    input: Buffer.from(bytes),
  });
  const header = pgm.toString("latin1", 0, 40).match(/^P5\s+(\d+)\s+(\d+)\s+(\d+)\s/);
  if (!header) throw new Error("unexpected pdftoppm output");
  const [hdr, w, h] = [header[0], Number(header[1]), Number(header[2])];
  const rows = Math.min(h, Math.round((bandPt / 72) * dpi));
  let ink = 0;
  for (let i = 0; i < rows * w; i++) if ((pgm[hdr.length + i] ?? 255) < 235) ink++;
  return ink / (rows * w);
}

describe.each(["corporate", "minimalist"] as const)("%s document PDFs", (template) => {
  const buildTemplate = (sample: DocumentRecord, company: Settings) => build({ ...sample, pdf_template: template }, company);
  it.skipIf(!ready).each(["quotation", "delivery_note", "tax_invoice"] as const)("identifies and numbers a single-page %s in its footer", async (type) => {
    const sample = doc(type);
    const text = pdfText(await buildTemplate(sample, settings));
    expect(text).toMatch(new RegExp(`\\|\\s+${sample.number}`));
    expect(text).toContain("Page 1 of 1");
  });

  it.skipIf(!ready)("prints the confirmed company TRN alongside supplier details", async () => {
    const text = pdfText(await buildTemplate(doc("tax_invoice"), settings));
    expect(text).toMatch(/TRN\s*:\s*105587507200003/);
    expect(text).toContain("Supplier:");
    // The client's TRN is still printed.
    expect(text).toMatch(/TRN\s*:\s*100512657600003/);
  });

  it.skipIf(!ready).each(["quotation", "delivery_note", "tax_invoice"] as const)("shows only the small document title on continuation pages of a multi-page %s", async (type) => {
    const long = doc(type);
    long.items = Array.from({ length: 30 }, (_, i) => ({ id: `i${i}`, description: `Item ${i + 1}`, details: "", quantity: 1, unit: "Nos.", unit_price: 10 }));
    const bytes = await buildTemplate(long, settings);
    expect(pdfText(bytes)).toContain("Page 2 of");
    const first = pageText(bytes, 1);
    const second = pageText(bytes, 2);
    expect(second).toMatch(new RegExp(`\\|\\s+${long.number}`));
    expect(second).toMatch(/Page 2 of [3-9]/);
    expect(first).toContain(long.number);
    expect(first).toContain("AG ENGINEERING AND POWER");
    expect(first).toContain("Description / Specification");
    if (type === "tax_invoice") {
      expect(first).toContain("TAX INVOICE");
      expect(first).toContain("Supplier:");
      expect(first).toContain(OUR_TRN);
    }
    const title = type === "quotation" ? "QUOTATION" : type === "delivery_note" ? "DELIVERY NOTE" : "TAX INVOICE";
    expect(second).toContain(title);
    expect(pageText(bytes, 3)).toContain(title);
    expect(second).not.toContain("Supplier:");
    expect(second).not.toContain(OUR_TRN);
    expect(second).not.toContain("Invoice No.");
    expect(second).not.toContain("Delivery Note No.");
    expect(second).not.toContain("Quotation No.");
    expect(second).not.toContain("Description / Specification");
    expect(second).not.toContain("AG ENGINEERING AND POWER");
    expect(second).toMatch(/Item \d+/);
    // Letterhead band (logo + contact details, top ~120pt) is drawn on page 1 but not page 2.
    expect(inkInTopBand(bytes, 1, 20)).toBeGreaterThan(0.05);
    expect(inkInTopBand(bytes, 2, 20)).toBeLessThan(0.01);
  });
});
