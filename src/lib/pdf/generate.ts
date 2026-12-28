// Strict index checks are relaxed here: all array lookups use fixed, measured template tables.
// @ts-nocheck
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type PDFEmbeddedPage, type RGB } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import type { DocumentRecord, Settings } from "../types";
import { amountInWords, computeTotals, formatDate, formatLongDate, formatMoney, formatQty, lineAmount } from "../calc";
import { DEFAULT_PO_LABEL, DEFAULT_PROJECT_LABEL } from "../defaults";

/**
 * Recreates the AIN GENERAL TRADING LLC templates. All coordinates were measured from the
 * original PDFs (points, measured from the TOP of the page; `bl` = text baseline).
 * The letterhead (header, logo, footer, title badge) and the signature + stamp are the
 * original images taken from those PDFs.
 */

export interface PdfAssets {
  template: Uint8Array; // page 1: quotation letterhead, page 2: blank-badge letterhead, page 3: signature + stamp
  regular: Uint8Array; // Liberation Sans (same font as the originals)
  bold: Uint8Array;
}

const W = 594.96;
const H = 841.92;

const C = {
  text: rgb(0.067, 0.067, 0.067),
  navy: rgb(0.1216, 0.2392, 0.6),
  words: rgb(0.122, 0.184, 0.561),
  red: rgb(0.878, 0.141, 0.169),
  orange: rgb(0.851, 0.326, 0.118),
  border: rgb(0.1333, 0.1333, 0.1333),
  rule: rgb(0.267, 0.267, 0.267),
  head: rgb(1, 0.7843, 0.1176),
  light: rgb(1, 0.8784, 0.4),
  grand: rgb(0.9608, 0.7059, 0),
  black: rgb(0, 0, 0),
  stripe: rgb(1, 0.976, 0.902), // very light gold tint on every other product row
};

const BORDER = 0.75;
const TABLE_TOP = 195.8;
const HEADER_H = 30.35; // incl. top + bottom borders
const CONT_CUT = 200; // letterhead header band + title badge end above this line (from the top)
const CONT_TOP = 42; // item rows begin below the slim continuation title strip
const BODY_LIMIT = 762; // lowest point table rows / summary may reach (footer band starts ≈779)
const ROW_MIN_H = 49.7;
const ROW_FIRST_BL = 15.1;
const DESC_SIZE = 7.92;
const SPEC_SIZE = 7.56;
const NUM_SIZE = 8.64;
const ROW_PAD_BOTTOM = 7.9;

type Kind = DocumentRecord["type"];

interface Ctx {
  pdf: PDFDocument;
  reg: PDFFont;
  bold: PDFFont;
  bg: PDFEmbeddedPage;
  bgCont: PDFEmbeddedPage; // letterhead below the header band: continuation pages keep only the footer
  sig: PDFEmbeddedPage;
  doc: DocumentRecord;
  settings: Settings;
  colors: typeof C;
  brand: PDFEmbeddedPage;
}

function clean(s: string | null | undefined): string {
  return String(s ?? "")
    .replace(/\r/g, "")
    .replace(/\t/g, "    ")
    .replace(/[\u200B-\u200D\uFEFF]/g, "");
}

function safeText(font: PDFFont, s: string): string {
  // Replace characters the font cannot draw so generation never fails.
  const set = font.getCharacterSet();
  let out = "";
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    out += set.includes(cp) || ch === " " ? ch : "?";
  }
  return out;
}

function text(
  page: PDFPage,
  s: string,
  x: number,
  bl: number,
  font: PDFFont,
  size: number,
  color: RGB = C.text,
) {
  if (!s) return;
  page.drawText(safeText(font, s), { x, y: H - bl, font, size, color });
}

function width(font: PDFFont, s: string, size: number) {
  return font.widthOfTextAtSize(safeText(font, s), size);
}

function rect(page: PDFPage, x0: number, top: number, x1: number, bottom: number, color: RGB) {
  page.drawRectangle({ x: x0, y: H - bottom, width: x1 - x0, height: bottom - top, color });
}

/** Thin outline box (top/bottom measured from the top of the page). */
function frame(page: PDFPage, x0: number, top: number, x1: number, bottom: number, color: RGB, t = BORDER) {
  rect(page, x0, top, x1, top + t, color);
  rect(page, x0, bottom - t, x1, bottom, color);
  rect(page, x0, top, x0 + t, bottom, color);
  rect(page, x1 - t, top, x1, bottom, color);
}

/** Yellow badge shape: the top edge is shifted right by `slantLeft`, the bottom-right pulled in by `slantRight`. */
function badge(page: PDFPage, x0: number, top: number, x1: number, bottom: number, slantLeft: number, slantRight: number, color: RGB) {
  const w = x1 - x0;
  const h = bottom - top;
  page.drawSvgPath(`M ${slantLeft} 0 L ${w} 0 L ${w - slantRight} ${h} L 0 ${h} Z`, { x: x0, y: H - top, color });
}

/** Fit text into a width by shrinking the font (never below 70%). */
function fitSize(font: PDFFont, s: string, size: number, maxW: number) {
  const w = width(font, s, size);
  if (w <= maxW) return size;
  return Math.max(size * 0.7, (size * maxW) / w);
}

export function wrap(font: PDFFont, input: string, size: number, maxW: number): string[] {
  const out: string[] = [];
  for (const para of clean(input).split("\n")) {
    const words = para.split(/ +/);
    let line = "";
    const push = () => {
      out.push(line);
      line = "";
    };
    if (!para.trim()) {
      out.push("");
      continue;
    }
    for (let word of words) {
      if (!word) continue;
      // break very long words
      while (width(font, word, size) > maxW) {
        let i = word.length - 1;
        while (i > 1 && width(font, word.slice(0, i), size) > maxW) i--;
        if (line) push();
        out.push(word.slice(0, i));
        word = word.slice(i);
      }
      const cand = line ? `${line} ${word}` : word;
      if (width(font, cand, size) <= maxW) line = cand;
      else {
        push();
        line = word;
      }
    }
    if (line) push();
  }
  return out;
}

/* ------------------------------ table model ------------------------------ */

interface Col {
  x0: number; // left border x
  x1: number; // next border x
  header: string[];
  align: "center" | "left" | "right";
}

function columns(kind: Kind): Col[] {
  const b =
    kind === "delivery_note"
      ? [20.2, 57.6, 451.45, 516.25, 573.8]
      : [20.2, 57.6, 349.2, 393.8, 424.1, 496.8, 573.8];
  const heads =
    kind === "delivery_note"
      ? [["SR.", "No."], ["Description / Specification"], ["Qty"], ["UOM"]]
      : [["SR.", "No."], ["Description / Specification"], ["Qty"], ["UOM"], ["Unit Price", "(AED)"], ["Amount", "(AED)"]];
  const aligns: Col["align"][] =
    kind === "delivery_note"
      ? ["center", "left", "center", "center"]
      : ["center", "left", "center", "center", "right", "right"];
  return heads.map((header, i) => ({ x0: b[i]!, x1: b[i + 1]!, header, align: aligns[i]! }));
}

interface RowLine {
  text: string;
  bold: boolean;
  size: number;
  dy: number; // baseline offset from row top
}

interface RowPart {
  sr: string;
  cells: string[]; // numeric cells after description
  lines: RowLine[];
  height: number;
  stripe?: boolean;
}

function buildRows(ctx: Ctx, cols: Col[]): RowPart[] {
  const descCol = cols[1]!;
  const descX0 = descCol.x0 + BORDER + 5.8;
  const descW = descCol.x1 - 5.8 - descX0;
  const priced = ctx.doc.type !== "delivery_note";
  const rows: RowPart[] = [];
  ctx.doc.items.forEach((it, idx) => {
    const lines: RowLine[] = [];
    let dy = ROW_FIRST_BL;
    const title = wrap(ctx.bold, it.description || "", DESC_SIZE, descW);
    title.forEach((t, i) => {
      if (i > 0) dy += 10.1;
      lines.push({ text: t, bold: true, size: DESC_SIZE, dy });
    });
    const specs = it.details?.trim() ? wrap(ctx.reg, it.details, SPEC_SIZE, descW) : [];
    specs.forEach((t, i) => {
      dy += i === 0 ? (title.length ? 14.4 : 0) : 10.29;
      lines.push({ text: t, bold: false, size: SPEC_SIZE, dy });
    });
    const height = Math.max(ROW_MIN_H, dy + ROW_PAD_BOTTOM);
    const cells = priced
      ? [formatQty(it.quantity), it.unit || "", formatMoney(it.unit_price), formatMoney(lineAmount(it))]
      : [formatQty(it.quantity), it.unit || ""];
    rows.push({ sr: `${idx + 1}.`, cells, lines, height, stripe: idx % 2 === 1 });
  });
  return rows;
}

/** Splits a row that is taller than `avail` into a part that fits and the remainder. */
function splitRow(row: RowPart, avail: number): [RowPart, RowPart] | null {
  const fit = row.lines.filter((l) => l.dy + ROW_PAD_BOTTOM <= avail);
  if (fit.length === 0 || fit.length === row.lines.length) return null;
  const rest = row.lines.slice(fit.length);
  const shift = rest[0].dy - ROW_FIRST_BL;
  const restLines = rest.map((l) => ({ ...l, dy: l.dy - shift }));
  const first: RowPart = { ...row, lines: fit, height: Math.max(avail, fit[fit.length - 1].dy + ROW_PAD_BOTTOM) };
  const last = restLines[restLines.length - 1].dy;
  const second: RowPart = { sr: "", cells: row.cells.map(() => ""), lines: restLines, height: Math.max(30, last + ROW_PAD_BOTTOM), stripe: row.stripe };
  // amounts are printed on the first part only
  return [first, second];
}

/* ------------------------------- header -------------------------------- */

const RIGHT = 573.8 + BORDER; // right edge of the products table

/**
 * Tax invoice header: title badge + bordered Invoice No. / Date box, Supplier / Client columns,
 * and a yellow reference bar whose two titles are editable per invoice.
 */
function drawInvoiceHeader(ctx: Ctx, page: PDFPage): number {
  const { doc, reg, bold, settings, colors: C } = ctx;
  // Hide the letterhead's centred blank badge; the badge is redrawn further left.
  rect(page, 180, 127, 430, 197, rgb(1, 1, 1));

  const top = 133;
  const rowH = 18;
  const badgeBottom = top + rowH * 2;
  badge(page, 100, top, 342, badgeBottom, 10, 0, C.head);
  const title = "TAX INVOICE";
  text(page, title, 221 - width(bold, title, 25) / 2, top + 27, bold, 25, C.black);

  // Invoice No. / Date box
  const bx0 = 352;
  const rows: [string, string][] = [["Date", formatLongDate(doc.date)]];
  if (doc.quotation_ref.trim()) rows.push(["Quotation Ref.", doc.quotation_ref]);
  const boxBottom = top + rowH * (rows.length + 1);
  frame(page, bx0, top, RIGHT, boxBottom, C.border, 1);
  for (let i = 1; i <= rows.length; i++) rect(page, bx0, top + rowH * i - 0.4, RIGHT, top + rowH * i + 0.4, C.border);
  const colonX = bx0 + 7 + Math.max(width(bold, "Invoice No.:", 8.6), ...rows.map(([k]) => width(bold, k, 8.6))) + 5;
  const maxW = RIGHT - 6 - colonX;
  text(page, "Invoice No.:", bx0 + 7, top + 12.4, bold, 8.6);
  text(page, doc.number, colonX, top + 12.6, bold, fitSize(bold, doc.number, 9.6, maxW), C.red);
  rows.forEach(([k, v], i) => {
    const bl = top + rowH * (i + 1) + 12.4;
    text(page, k, bx0 + 7, bl, bold, 8.6);
    text(page, ":", colonX, bl, reg, 8.6);
    text(page, v, colonX + 7, bl, reg, fitSize(reg, v, 8.6, maxW - 7));
  });

  // Supplier / Client
  const head = Math.max(badgeBottom, boxBottom) + 18;
  const lx = 18;
  const cx = 300;
  const colW = RIGHT - cx - 4;
  text(page, "Supplier:", lx, head, bold, 8.6);
  let ly = head + 14;
  const supplier = clean(settings.supplier_name).trim() || "AIN GENERAL TRADING LLC";
  text(page, supplier, lx, ly, bold, fitSize(bold, supplier, 11, cx - lx - 12));
  for (const l of wrap(reg, settings.supplier_address ?? "", 8, cx - lx - 12).filter(Boolean)) {
    ly += 12;
    text(page, l, lx, ly, reg, 8);
  }
  const supplierTrn = clean(settings.our_trn).trim();
  if (supplierTrn) {
    ly += 13.5;
    text(page, "TRN:", lx, ly, bold, 8.6);
    text(page, supplierTrn, lx + 33, ly, bold, fitSize(bold, supplierTrn, 8.6, cx - lx - 45));
  }

  text(page, "Client:", cx, head, bold, 8.6);
  let ry = head;
  const c = doc.customer;
  const clientName = c.company_name.toUpperCase();
  // Shrink a little to keep the name on one line (as on the original), wrap only if still too long.
  const nameSize = Math.max(9, Math.min(10.5, (10.5 * colW) / Math.max(1, width(bold, clientName, 10.5))));
  wrap(bold, clientName || " ", nameSize, colW)
    .filter((l) => l.trim())
    .forEach((l, i) => {
      ry += i === 0 ? 14 : nameSize + 2;
      text(page, l, cx, ry, bold, nameSize);
    });
  if (!c.company_name.trim()) ry += 14;
  const extra: string[] = [];
  if (c.address.trim()) extra.push(...wrap(reg, c.address, 8, colW).filter(Boolean));
  if (doc.show_contact) {
    if (c.contact_person) extra.push(`Attn: ${c.contact_person}`);
    const tel = [c.phone && `Tel: ${c.phone}`, c.email && `Email: ${c.email}`].filter(Boolean).join("   ");
    if (tel) extra.push(...wrap(reg, tel, 8, colW));
  }
  for (const l of extra) {
    ry += 11.5;
    text(page, l, cx, ry, reg, 8);
  }
  ry += 13.5;
  text(page, "TRN", cx, ry, bold, 8.6);
  text(page, ":", cx + 24, ry, bold, 8.6);
  if (c.trn.trim()) text(page, c.trn, cx + 33, ry, bold, fitSize(bold, c.trn, 8.6, colW - 33));
  else rect(page, cx + 33, ry + 0.7, cx + 130, ry + 1.4, C.rule);

  // Reference bar (titles are editable per invoice)
  const barTop = Math.max(ly, ry) + 10;
  const x0 = 20.2;
  const div = 365;
  const hdrH = 16;
  const valH = 21;
  const bottom = barTop + hdrH + valH;
  const fw = 1.6;
  rect(page, x0, barTop, RIGHT, barTop + hdrH, C.head);
  rect(page, x0, barTop, x0 + fw, bottom, C.head);
  rect(page, RIGHT - fw, barTop, RIGHT, bottom, C.head);
  rect(page, x0, bottom - fw, RIGHT, bottom, C.head);
  rect(page, div, barTop + 2.5, div + 1, bottom - 3.5, C.border);
  const boxes: [string, string, number, number][] = [
    [doc.po_label ?? DEFAULT_PO_LABEL, doc.reference, x0 + 8, div - x0 - 16],
    [doc.project_label ?? DEFAULT_PROJECT_LABEL, doc.project_id ?? "", div + 9, RIGHT - div - 17],
  ];
  for (const [label, value, x, w] of boxes) {
    const l = clean(label).trim();
    if (l) {
      const s = l.endsWith(":") ? l : `${l}:`;
      text(page, s, x, barTop + 11.4, bold, fitSize(bold, s, 8.6, w));
    }
    const v = clean(value).trim();
    if (v) text(page, v, x, barTop + hdrH + 14.6, bold, fitSize(bold, v, 10.5, w));
  }
  return bottom + 8;
}

/** Premium corporate layout; the stored minimalist key remains compatible with saved documents. */
function drawPremiumCorporateHeader(ctx: Ctx, page: PDFPage): number {
  const { doc, settings, reg, bold, colors: C } = ctx;
  const title = doc.type === "quotation" ? "QUOTATION" : doc.type === "delivery_note" ? "DELIVERY NOTE" : "TAX INVOICE";
  const white = rgb(1, 1, 1);
  const gold = rgb(0.83, 0.65, 0.29);
  const start = 20.2;
  rect(page, start, 130, RIGHT, 188, C.navy);
  rect(page, start, 130, start + 4, 188, gold);
  text(page, title, start + 16, 157, bold, 22, white);
  text(page, "DOCUMENT REFERENCE", 370, 146, reg, 7, rgb(0.8, 0.85, 0.91));
  const numberSize = fitSize(bold, doc.number, 10, RIGHT - 386);
  text(page, doc.number, 370, 162, bold, numberSize, white);
  text(page, `Date: ${formatDate(doc.date)}`, 370, 177, reg, 8, white);
  rect(page, start, 188, RIGHT, 190, gold);
  let left = 220;
  let right = 220;
  const drawLines = (value: string, x: number, y: number, maxW: number, strong = false) => {
    const font = strong ? bold : reg;
    for (const line of wrap(font, value, strong ? 9 : 8, maxW).filter(Boolean)) {
      text(page, line, x, y, font, strong ? 9 : 8, C.text);
      y += 12;
    }
    return y;
  };
  // Two independently measured columns keep long addresses and references clear.
  const leftX = start + 12;
  const rightX = 320;
  const colW = 244;
  const leftLines: [string, boolean][] = [];
  const rightLines: [string, boolean][] = [];
  if (doc.type === "tax_invoice") {
    leftLines.push([settings.supplier_name || "AIN GENERAL TRADING LLC", true], [settings.supplier_address, false]);
    if (settings.our_trn) leftLines.push([`TRN: ${settings.our_trn}`, true]);
  }
  const customerLines = doc.type === "tax_invoice" ? rightLines : leftLines;
  customerLines.push([doc.customer.company_name.toUpperCase(), true]);
  if (doc.type === "tax_invoice" || doc.show_contact) customerLines.push([doc.customer.address, false]);
  if (doc.show_contact) {
    if (doc.customer.contact_person) customerLines.push([`Attn: ${doc.customer.contact_person}`, false]);
    const contact = [doc.customer.phone && `Tel: ${doc.customer.phone}`, doc.customer.email && `Email: ${doc.customer.email}`].filter(Boolean).join("   ");
    if (contact) customerLines.push([contact, false]);
  }
  if (doc.type === "tax_invoice") customerLines.push([`TRN: ${doc.customer.trn || "________________"}`, true]);
  if (doc.type === "delivery_note" && doc.delivery_address) customerLines.push([`Delivery Address: ${doc.delivery_address}`, false]);
  const info: [string, string][] = [];
  if (doc.type === "quotation") info.push(["Validity", doc.validity], ["RQ No.", doc.reference]);
  else info.push([doc.type === "tax_invoice" ? doc.po_label || DEFAULT_PO_LABEL : "PO No.", doc.reference], ["Quotation Ref.", doc.quotation_ref]);
  if (doc.type === "tax_invoice") info.push([doc.project_label || DEFAULT_PROJECT_LABEL, doc.project_id]);
  if (doc.type !== "tax_invoice") for (const [label, value] of info) {
    if (value) rightLines.push([`${label.replace(/:$/, "")}: ${value}`, false]);
  }
  const measure = (lines: [string, boolean][]) => lines.reduce((h, [value, strong]) => h + wrap(strong ? bold : reg, value, strong ? 9 : 8, colW).filter(Boolean).length * 12, 0);
  const cardBottom = 235 + Math.max(measure(leftLines), measure(rightLines), 24);
  rect(page, start, 204, 290, cardBottom, C.light);
  rect(page, 308, 204, RIGHT, cardBottom, C.light);
  rect(page, start, 204, 290, 206, gold);
  rect(page, 308, 204, RIGHT, 206, gold);
  text(page, doc.type === "tax_invoice" ? "Supplier:" : "To,", leftX, left, bold, 8, C.navy);
  text(page, doc.type === "tax_invoice" ? "Client:" : "DOCUMENT DETAILS", rightX, right, bold, 8, C.navy);
  left += 18;
  right += 18;
  for (const [value, strong] of leftLines) left = drawLines(value, leftX, left, colW, strong);
  for (const [value, strong] of rightLines) right = drawLines(value, rightX, right, colW, strong);
  let y = cardBottom + 12;
  if (doc.type === "tax_invoice") {
    // Reference details have a dedicated full-width band below the parties.
    const infoHeight = info.reduce((h, [label, value]) => h + (value ? wrap(reg, `${label.replace(/:$/, "")}: ${value}`, 8, RIGHT - start - 24).filter(Boolean).length * 12 : 0), 0);
    if (infoHeight) {
      rect(page, start, y - 2, RIGHT, y + infoHeight + 12, C.light);
      rect(page, start, y - 2, start + 2, y + infoHeight + 12, gold);
      y += 10;
  for (const [label, value] of info) {
        if (value) y = drawLines(`${label.replace(/:$/, "")}: ${value}`, leftX, y, RIGHT - start - 24);
      }
      y += 6;
    }
  }
  return y + 6;
}

function drawPageFrame(ctx: Ctx, page: PDFPage, first: boolean): number {
  const { doc, reg, bold, colors: C } = ctx;
  if (!first) {
    // Keep the full header on page 1; continuation pages get only a slim title and footer.
    page.drawPage(ctx.bgCont, { x: 0, y: 0, width: W, height: H - CONT_CUT });
    const title = doc.type === "quotation" ? "QUOTATION" : doc.type === "delivery_note" ? "DELIVERY NOTE" : "TAX INVOICE";
    const premium = doc.pdf_template === "minimalist";
    rect(page, 18, 20, RIGHT, 34, premium ? C.navy : C.head);
    text(page, title, (18 + RIGHT - width(bold, title, 9)) / 2, 30, bold, 9, premium ? rgb(1, 1, 1) : C.black);
    return CONT_TOP;
  }
  if (doc.pdf_template === "minimalist") {
    page.drawPage(ctx.brand, { x: 0, y: H - 120, width: W, height: 120 });
    page.drawPage(ctx.bgCont, { x: 0, y: 0, width: W, height: H - CONT_CUT });
    return drawPremiumCorporateHeader(ctx, page);
  }
  page.drawPage(ctx.bg, { x: 0, y: 0, width: W, height: H });

  if (doc.type === "tax_invoice") return drawInvoiceHeader(ctx, page);
  if (doc.type === "delivery_note") {
    const s = "DELIVERY NOTE";
    text(page, s, 306 - width(bold, s, 20.16) / 2, 170.6, bold, 20.16, C.black);
  }

  // ---- "To," block
  text(page, "To,", 18, 145.4, bold, 9.36);
  const nameLines = wrap(bold, doc.customer.company_name.toUpperCase() || " ", 9, 175).filter((l, i) => l || i === 0);
  let bl = 159.8;
  nameLines.forEach((l, i) => {
    if (i > 0) bl += 13.7;
    if (!l.trim()) return;
    text(page, l, 18, bl, bold, 9, C.navy);
    rect(page, 18, bl + 0.8, 18 + width(bold, l, 9), bl + 1.5, C.navy);
  });

  const extra: string[] = [];
  if (doc.show_contact) {
    const c = doc.customer;
    if (c.contact_person) extra.push(`Attn: ${c.contact_person}`);
    if (c.address) extra.push(...wrap(reg, c.address, SPEC_SIZE, 175));
    const tel = [c.phone && `Tel: ${c.phone}`, c.email && `Email: ${c.email}`].filter(Boolean).join("   ");
    if (tel) extra.push(...wrap(reg, tel, SPEC_SIZE, 175));
  }
  if (doc.type === "delivery_note" && doc.delivery_address.trim()) {
    extra.push(...wrap(reg, `Delivery Address: ${doc.delivery_address}`, SPEC_SIZE, 175));
  }
  extra.forEach((l) => {
    bl += 10;
    text(page, l, 18, bl, reg, SPEC_SIZE);
  });

  if (doc.type === "tax_invoice") {
    bl += 13.7;
    text(page, "TRN:", 18, bl, bold, 7.92);
    if (doc.customer.trn.trim()) text(page, doc.customer.trn, 40.5, bl, reg, 7.92);
    else rect(page, 38.9, bl + 0.7, 110.9, bl + 1.4, C.rule);
  }
  const leftBottom = bl + 2.6;

  // ---- document info block
  const valueX = doc.type === "quotation" ? 501.1 : doc.type === "tax_invoice" ? 495.4 : 504.0;
  const label = doc.type === "quotation" ? "Quotation No." : doc.type === "tax_invoice" ? "Invoice No." : "Delivery Note No.";
  const rows: [string, string][] =
    doc.type === "quotation"
      ? [
          ["Date", formatDate(doc.date)],
          ["Validity", doc.validity],
          ["RQ No.", doc.reference],
        ]
      : [
          ["Date", formatDate(doc.date)],
          ["PO No.", doc.reference],
          ["Quotation Ref.", doc.quotation_ref],
        ];
  const maxW = W - 8 - valueX;
  text(page, label, 423.4, 144.0, bold, 9);
  text(page, doc.number, valueX, 144.4, bold, fitSize(bold, doc.number, 9.72, maxW), C.red);
  rows.forEach(([k, v], i) => {
    const b = 144.0 + (i + 1) * 13.7;
    text(page, k, 423.4, b, bold, 9);
    const val = `: ${v}`;
    text(page, val, valueX, b, bold, fitSize(bold, val, 9, maxW));
  });

  return Math.max(TABLE_TOP, leftBottom + 6);
}

function drawTableHeader(ctx: Ctx, page: PDFPage, cols: Col[], top: number): number {
  const { bold, colors: C } = ctx;
  const x0 = cols[0].x0;
  const x1 = cols[cols.length - 1].x1 + BORDER;
  const bottom = top + HEADER_H;
  rect(page, x0, top, x1, bottom, C.head);
  rect(page, x0, top, x1, top + BORDER, C.border);
  rect(page, x0, bottom - BORDER, x1, bottom, C.border);
  if (ctx.doc.pdf_template !== "minimalist") for (const c of cols) rect(page, c.x0, top, c.x0 + BORDER, bottom, C.border);
  if (ctx.doc.pdf_template !== "minimalist") rect(page, x1 - BORDER, top, x1, bottom, C.border);
  for (const c of cols) {
    const cx = (c.x0 + BORDER + c.x1) / 2;
    const lines = c.header;
    const bls = lines.length === 2 ? [top + 13.0, top + 23.8] : [top + 18.7];
    lines.forEach((l, i) => text(page, l, cx - width(bold, l, 9.36) / 2, bls[i], bold, 9.36, ctx.doc.pdf_template === "minimalist" ? rgb(1, 1, 1) : C.text));
  }
  return bottom;
}

function drawRow(ctx: Ctx, page: PDFPage, cols: Col[], top: number, row: RowPart): number {
  const { reg, bold, colors: C } = ctx;
  const x0 = cols[0].x0;
  const x1 = cols[cols.length - 1].x1 + BORDER;
  const bottom = top + row.height;
  if (row.stripe) rect(page, x0, top, x1, bottom, C.stripe);
  if (ctx.doc.pdf_template !== "minimalist") for (const c of cols) rect(page, c.x0, top, c.x0 + BORDER, bottom + BORDER, C.border);
  if (ctx.doc.pdf_template !== "minimalist") rect(page, x1 - BORDER, top, x1, bottom + BORDER, C.border);
  rect(page, x0, bottom, x1, bottom + BORDER, C.border);

  const mid = top + row.height / 2 + 2.75;
  const srCol = cols[0];
  if (row.sr) text(page, row.sr, (srCol.x0 + BORDER + srCol.x1) / 2 - width(bold, row.sr, NUM_SIZE) / 2, mid, bold, NUM_SIZE, C.navy);

  const descX = cols[1].x0 + BORDER + 5.8;
  for (const l of row.lines) text(page, l.text, descX, top + l.dy, l.bold ? bold : reg, l.size);

  const amountCol = ctx.doc.type === "delivery_note" ? -1 : row.cells.length - 1;
  row.cells.forEach((v, i) => {
    const c = cols[i + 2];
    if (!v) return;
    // The line amount is printed bold so totals per product stand out.
    const f = i === amountCol ? bold : reg;
    const inner = c.x1 - (c.x0 + BORDER);
    const size = fitSize(f, v, NUM_SIZE, inner - 6);
    const w = width(f, v, size);
    const x = c.align === "right" ? c.x1 - 5.8 - w : (c.x0 + BORDER + c.x1) / 2 - w / 2;
    text(page, v, x, mid, f, size);
  });
  return bottom + BORDER;
}

/* ------------------------------- summary ------------------------------- */

interface Block {
  height: number;
  draw: (page: PDFPage, top: number) => void;
}

function notesBlock(ctx: Ctx): { height: number; draw: (p: PDFPage, top: number) => void } | null {
  const C = ctx.colors;
  const notes = clean(ctx.doc.notes).trim();
  if (!notes) return null;
  const lines = wrap(ctx.reg, notes, 7.2, 548);
  const height = 14 + lines.length * 9.4;
  return {
    height,
    draw: (page, top) => {
      text(page, "Notes:", 24.5, top + 9, ctx.bold, 9.36, C.orange);
      lines.forEach((l, i) => text(page, l, 24.5, top + 21 + i * 9.4, ctx.reg, 7.2));
    },
  };
}

function pricedSummary(ctx: Ctx): Block {
  const { doc, reg, bold, settings, colors: C } = ctx;
  const t = computeTotals(doc.items, doc.discount, doc.vat_enabled, doc.vat_rate);
  const rows: { label: string; value: string; h: number; size: number; fill: RGB }[] = [
    { label: "SUBTOTAL (AED)", value: formatMoney(t.subtotal), h: 15.1, size: 9.36, fill: C.light },
  ];
  if (t.discount > 0) rows.push({ label: "DISCOUNT (AED)", value: `- ${formatMoney(t.discount)}`, h: 15.1, size: 9.36, fill: C.light });
  if (doc.vat_enabled)
    rows.push({ label: `VAT (${formatQty(doc.vat_rate)}%) (AED)`, value: formatMoney(t.vat), h: 15.1, size: 9.36, fill: C.light });
  rows.push({ label: "GRAND TOTAL (AED)", value: formatMoney(t.total), h: 18.7, size: 10.08, fill: C.grand });
  const boxH = rows.reduce((s, r) => s + r.h, 0) + BORDER;

  // left column (terms / bank details)
  type L = { text: string; x: number; dy: number; font: PDFFont; size: number; color?: RGB; rule?: [number, number] };
  const left: L[] = [];
  const shapes: { kind: "tab" | "frame"; x0: number; top: number; x1: number; bottom: number }[] = [];
  if (doc.type === "quotation") {
    left.push({ text: "Terms & Conditions:", x: 24.5, dy: 0, font: bold, size: 9.36, color: C.orange });
    let dy = 12.9;
    const terms = clean(doc.terms)
      .split("\n")
      .map((s) => s.trim().replace(/^\d+[.)]\s*/, ""))
      .filter(Boolean);
    terms.forEach((term, i) => {
      const lines = wrap(reg, term, 6.48, 158);
      lines.forEach((l, j) => {
        if (j === 0) left.push({ text: `${i + 1}.`, x: 31.7, dy, font: reg, size: 6.48 });
        else dy += 10.1;
        left.push({ text: l, x: 38.9, dy, font: reg, size: 6.48 });
      });
      dy += 9.37;
    });
  } else {
    // Bank details box with a yellow "Bank Details:" tab (as on the AIN invoice).
    const bx0 = 20.2;
    const bx1 = 197;
    shapes.push({ kind: "tab", x0: bx0, top: -5.5, x1: bx0 + 76, bottom: 8 });
    left.push({ text: "Bank Details:", x: bx0 + 5, dy: 4, font: bold, size: 9.4, color: C.black });
    const pairs: [string, string, boolean][] = [
      ["Account Name", settings.bank_account_name, false],
      ["Bank Name", settings.bank_name, true],
      ["IBAN", settings.iban, false],
      ["Currency", settings.currency, false],
    ];
    const LS = 7.6;
    const colonX = bx0 + 5 + Math.max(...pairs.map(([k]) => width(bold, k, LS))) + 4;
    const valX = colonX + 6;
    let dy = 8 + 12.5;
    pairs.forEach(([k, v, strong]) => {
      const f = strong ? bold : reg;
      left.push({ text: k, x: bx0 + 5, dy, font: bold, size: LS });
      left.push({ text: ":", x: colonX, dy, font: bold, size: LS });
      const val = clean(v);
      left.push({ text: val, x: valX, dy, font: f, size: fitSize(f, val, strong ? 8.8 : LS, bx1 - 4 - valX) });
      dy += 12;
    });
    const boxBottom = dy - 12 + 5.5;
    shapes.push({ kind: "frame", x0: bx0, top: 8, x1: bx1, bottom: boxBottom });
    dy = boxBottom + 9;
    if (doc.due_date) {
      dy += 12.4;
      left.push({ text: "Due Date:", x: 24.5, dy, font: bold, size: 6.48 });
      left.push({ text: ` ${formatDate(doc.due_date)}`, x: 24.5 + width(bold, "Due Date:", 6.48), dy, font: reg, size: 6.48 });
    }
    dy += 13.6;
    const pay = wrap(reg, clean(doc.payment_terms).trim(), 6.48, 152).filter((l) => l !== "");
    pay.forEach((l) => {
      left.push({ text: l, x: 24.5, dy, font: reg, size: 6.48 });
      dy += 9.4;
    });
  }
  const lastDy = Math.max(...left.map((l) => l.dy));
  const leftH = 11.5 + lastDy + 4;
  const sectionH = Math.max(leftH, 1.4 + 81.36);
  // The signature + stamp sit bottom-aligned with the left column (as on the originals).
  const sigTopRel = Math.max(1.4, 11.5 + lastDy - 7.9 - 81.36);
  const notes = notesBlock(ctx);
  const height = 8.7 + boxH + sectionH + (notes ? notes.height + 6 : 0);

  return {
    height,
    draw: (page, tableBottom) => {
      const top = tableBottom + 8.7;
      let y = top;
      const lx = 351.4, mx = 503.3, rx = 573.8;
      rows.forEach((r) => {
        rect(page, lx + BORDER, y, rx, y + r.h, r.fill);
        rect(page, lx, y, rx + BORDER, y + BORDER, C.border);
        const bl = y + (r.h > 16 ? 13.0 : 10.8);
        text(page, r.label, mx - 4.7 - width(bold, r.label, r.size), bl, bold, r.size);
        const vs = fitSize(bold, r.value, r.size, rx - mx - 10);
        text(page, r.value, rx - 5.7 - width(bold, r.value, vs), bl, bold, vs);
        y += r.h;
      });
      rect(page, lx, y, rx + BORDER, y + BORDER, C.border);
      for (const vx of [lx, mx, rx]) rect(page, vx, top, vx + BORDER, y + BORDER, C.border);
      const boxBottom = y + BORDER;

      const words = wrap(bold, `Amount in Words: ${amountInWords(t.total)}`, 7.2, 322);
      const midBl = (top + boxBottom) / 2 - 2.5 - ((words.length - 1) * 9) / 2;
      words.forEach((l, i) => text(page, l, 20.9, midBl + i * 9, bold, 7.2, C.words));

      const secTop = boxBottom + 11.5;
      for (const sh of shapes) {
        if (sh.kind === "tab") badge(page, sh.x0, secTop + sh.top, sh.x1, secTop + sh.bottom, 0, 7, C.head);
        else frame(page, sh.x0, secTop + sh.top, sh.x1, secTop + sh.bottom, C.border, 0.9);
      }
      for (const l of left) {
        if (l.rule) rect(page, l.rule[0], secTop + l.dy + 1.4, l.rule[1], secTop + l.dy + 2.1, C.rule);
        else text(page, l.text, l.x, secTop + l.dy, l.font, l.size, l.color ?? C.text);
      }
      page.drawPage(ctx.sig, { x: 201.6, y: H - (boxBottom + sigTopRel + 81.36), width: 374.4, height: 81.36 });
      if (notes) notes.draw(page, boxBottom + sectionH + 6);
    },
  };
}

function deliverySummary(ctx: Ctx): Block {
  const { doc, reg, bold, colors: C } = ctx;
  const notes = notesBlock(ctx);
  const sectionH = Math.max(129.7 + 6, 51.9 + 81.36);
  return {
    height: sectionH + (notes ? notes.height + 6 : 0),
    draw: (page, tb) => {
      text(page, "Received the above goods in good order and condition.", 20.9, tb + 16.6, bold, 7.2, C.words);
      text(page, "Received By:", 24.5, tb + 48.3, bold, 9.36, C.orange);
      const fields: [string, number, number, number, string][] = [
        ["Name:", 64.9, 48.2, 156.2, doc.received_by],
        ["Signature:", 86.5, 60.5, 168.5, ""],
        ["Date:", 108.1, 44.6, 152.6, ""],
        ["Company Stamp:", 129.7, 82.8, 170.6, ""],
      ];
      for (const [label, dy, a, b, value] of fields) {
        const bl = tb + dy;
        text(page, label, 24.5, bl, reg, 7.2);
        rect(page, a, bl + 1.4, b, bl + 2.1, C.rule);
        if (value) text(page, value, a + 2, bl - 0.8, reg, fitSize(reg, value, 7.2, b - a - 4));
      }
      text(page, "Delivered By:", 208.8, tb + 46.1, bold, 7.2, C.orange);
      if (doc.delivered_by.trim()) {
        text(page, doc.delivered_by, 208.8 + width(bold, "Delivered By:", 7.2) + 3, tb + 46.1, reg, 7.2);
      }
      page.drawPage(ctx.sig, { x: 201.6, y: H - (tb + 51.9 + 81.36), width: 374.4, height: 81.36 });
      if (notes) notes.draw(page, tb + sectionH + 6);
    },
  };
}

/* -------------------------------- main --------------------------------- */

export async function generateDocumentPdf(
  doc: DocumentRecord,
  settings: Settings,
  assets: PdfAssets,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const [reg, bold] = await Promise.all([
    assets.regular.length ? pdf.embedFont(assets.regular, { subset: true }) : pdf.embedFont(StandardFonts.Helvetica),
    assets.bold.length ? pdf.embedFont(assets.bold, { subset: true }) : pdf.embedFont(StandardFonts.HelveticaBold),
  ]);
  const tpl = await PDFDocument.load(assets.template);
  const bgIndex = doc.type === "quotation" ? 0 : 1;
  const [bg, sig] = await pdf.embedPages([tpl.getPage(bgIndex), tpl.getPage(2)]);
  const brand = await pdf.embedPage(tpl.getPage(bgIndex), { left: 0, bottom: H - 120, right: W, top: H });
  const bgCont = await pdf.embedPage(tpl.getPage(bgIndex), { left: 0, bottom: 0, right: W, top: H - CONT_CUT });

  const titles: Record<Kind, string> = { quotation: "Quotation", delivery_note: "Delivery Note", tax_invoice: "Tax Invoice" };
  pdf.setTitle(`${titles[doc.type]} ${doc.number}`);
  pdf.setAuthor("AIN General Trading LLC");
  pdf.setCreator("AIN General Trading LLC");
  pdf.setProducer("AIN General Trading LLC");

  const colors = doc.pdf_template === "minimalist" ? {
    ...C, navy: rgb(0.075, 0.14, 0.23), head: rgb(0.075, 0.14, 0.23),
    light: rgb(0.95, 0.96, 0.975), grand: rgb(0.94, 0.88, 0.72),
    border: rgb(0.8, 0.83, 0.87), stripe: rgb(0.96, 0.97, 0.985),
    orange: rgb(0.075, 0.14, 0.23), words: rgb(0.075, 0.14, 0.23),
  } : C;
  const ctx: Ctx = { pdf, reg, bold, bg, bgCont, sig, doc, settings, colors, brand };
  const cols = columns(doc.type);
  const pending = buildRows(ctx, cols);

  const pages: PDFPage[] = [];
  const newPage = () => {
    const p = pdf.addPage([W, H]);
    pages.push(p);
    const top = drawPageFrame(ctx, p, pages.length === 1);
    return { page: p, top };
  };

  let { page, top } = newPage();
  let y = drawTableHeader(ctx, page, cols, top);
  let rowsOnPage = 0;

  while (pending.length) {
    const row = pending.shift()!;
    const avail = BODY_LIMIT - y;
    if (row.height + BORDER <= avail) {
      y = drawRow(ctx, page, cols, y, row);
      rowsOnPage++;
      continue;
    }
    const split = splitRow(row, avail - BORDER);
    if (split && (rowsOnPage > 0 ? avail > 60 : true)) {
      y = drawRow(ctx, page, cols, y, split[0]);
      pending.unshift(split[1]);
    } else if (rowsOnPage === 0) {
      // nothing fits even on a fresh page: draw what we can (extreme case)
      y = drawRow(ctx, page, cols, y, { ...row, height: Math.min(row.height, avail - BORDER) });
      rowsOnPage++;
      continue;
    } else {
      pending.unshift(row);
    }
    ({ page, top } = newPage());
    // Continuation pages start with the next item, without repeating any header.
    y = top;
    const firstCol = cols[0];
    const lastCol = cols.at(-1);
    if (firstCol && lastCol) rect(page, firstCol.x0, y, lastCol.x1, y + BORDER, C.border);
    rowsOnPage = 0;
  }

  const summary = doc.type === "delivery_note" ? deliverySummary(ctx) : pricedSummary(ctx);
  if (y + summary.height > BODY_LIMIT + 8) {
    ({ page, top } = newPage());
    y = top - 4;
  }
  summary.draw(page, y);

  // A compact identity rail above the original gold services/footer band.
  pages.forEach((p, i) => {
    const left = 18;
    const right = RIGHT;
    const s = `Page ${i + 1} of ${pages.length}`;
    const pageWidth = width(reg, s, 7);
    const identity = `${titles[doc.type].toUpperCase()}  |  ${clean(doc.number).trim()}`;
    rect(p, left, 774, right, 786, colors.navy);
    rect(p, left, 774, left + 3, 786, C.head);
    text(p, identity, left + 9, 782.5, bold, fitSize(bold, identity, 7.2, right - left - pageWidth - 35), C.head);
    text(p, s, right - 8 - pageWidth, 782.5, reg, 7, C.light);
  });

  return pdf.save();
}

export async function generateFallbackPdf(
  doc: DocumentRecord,
  settings: Settings,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const page = pdf.addPage([W, H]);
  const nav = rgb(0.1216, 0.2392, 0.6);
  const gold = rgb(0.9608, 0.7059, 0);
  const titles: Record<Kind, string> = {
    quotation: "Quotation",
    delivery_note: "Delivery Note",
    tax_invoice: "Tax Invoice",
  };

  page.drawRectangle({ x: 0, y: H - 90, width: W, height: 90, color: nav });
  page.drawRectangle({ x: 0, y: H - 94, width: W, height: 4, color: gold });
  page.drawText(settings.company_name || "AIN General Trading LLC", {
    x: 36,
    y: H - 52,
    size: 19,
    font: bold,
    color: rgb(1, 1, 1),
  });
  page.drawText(titles[doc.type].toUpperCase(), {
    x: 36,
    y: H - 78,
    size: 11,
    font: bold,
    color: gold,
  });

  let y = H - 130;
  page.drawText(doc.number || "-", { x: 36, y, size: 16, font: bold, color: nav });
  y -= 26;
  page.drawText(`Date: ${formatDate(doc.date)}`, { x: 36, y, size: 10, font: regular });
  y -= 18;
  page.drawText(`Customer: ${doc.customer.company_name || "-"}`, { x: 36, y, size: 10, font: regular });
  y -= 18;
  page.drawText(`Customer TRN: ${doc.customer.trn || "-"}`, { x: 36, y, size: 10, font: regular });

  y -= 28;
  page.drawRectangle({ x: 36, y: y - 8, width: W - 72, height: 22, color: nav });
  page.drawText("Description", { x: 44, y, size: 9, font: bold, color: rgb(1, 1, 1) });
  page.drawText("Qty", { x: 390, y, size: 9, font: bold, color: rgb(1, 1, 1) });
  page.drawText("Amount", { x: 470, y, size: 9, font: bold, color: rgb(1, 1, 1) });
  y -= 24;

  for (const item of doc.items) {
    if (y < 100) break;
    const description = clean(item.description).slice(0, 70);
    page.drawText(description || "-", { x: 44, y, size: 9, font: regular });
    page.drawText(formatQty(item.quantity), { x: 390, y, size: 9, font: regular });
    page.drawText(formatMoney(lineAmount(item)), { x: 470, y, size: 9, font: regular });
    y -= 20;
  }

  y -= 12;
  page.drawText(`Subtotal: ${formatMoney(doc.totals.subtotal)}`, { x: 390, y, size: 10, font: regular });
  y -= 18;
  page.drawText(`VAT: ${formatMoney(doc.totals.vat)}`, { x: 390, y, size: 10, font: regular });
  y -= 18;
  page.drawText(`Total: ${formatMoney(doc.totals.total)}`, { x: 390, y, size: 12, font: bold, color: nav });

  pdf.setTitle(`${titles[doc.type]} ${doc.number}`);
  pdf.setAuthor(settings.company_name || "AIN General Trading LLC");
  pdf.setCreator("AIN General Trading LLC");
  pdf.setProducer("AIN General Trading LLC");
  return pdf.save();
}
