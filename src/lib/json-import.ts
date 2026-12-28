import { computeTotals, num } from "./calc";
import { newId } from "./defaults";
import { DOC_LABEL, DOC_TYPES, type DocType, type DocumentRecord, type LineItem } from "./types";

/**
 * AI JSON Import: a per-document-type JSON template built from the real DocumentRecord
 * field names, and a parser that merges pasted JSON into the current form state.
 * Fields that are missing, null or "" keep their current value; `items`, when given,
 * replaces the product list. Totals are never imported — they are recalculated.
 */

type Kind = "text" | "date" | "number" | "bool";

const CUSTOMER_FIELDS: Record<DocType, string[]> = {
  quotation: ["company_name", "contact_person", "address", "email", "phone", "trn"],
  delivery_note: ["company_name", "contact_person", "address", "email", "phone"],
  tax_invoice: ["company_name", "contact_person", "address", "email", "phone", "trn"],
};

const ITEM_FIELDS: Record<DocType, string[]> = {
  quotation: ["description", "details", "quantity", "unit", "unit_price"],
  delivery_note: ["description", "details", "quantity", "unit"],
  tax_invoice: ["description", "details", "quantity", "unit", "unit_price"],
};

/** Document-level fields shown in each form, in form order. */
const DOC_FIELDS: Record<DocType, [keyof DocumentRecord, Kind][]> = {
  quotation: [
    ["number", "text"],
    ["date", "date"],
    ["validity", "text"],
    ["reference", "text"],
    ["show_contact", "bool"],
    ["discount", "number"],
    ["vat_enabled", "bool"],
    ["vat_rate", "number"],
    ["terms", "text"],
    ["notes", "text"],
  ],
  delivery_note: [
    ["number", "text"],
    ["date", "date"],
    ["reference", "text"],
    ["quotation_ref", "text"],
    ["delivery_address", "text"],
    ["show_contact", "bool"],
    ["received_by", "text"],
    ["delivered_by", "text"],
    ["notes", "text"],
  ],
  tax_invoice: [
    ["number", "text"],
    ["date", "date"],
    ["quotation_ref", "text"],
    ["po_label", "text"],
    ["reference", "text"],
    ["project_label", "text"],
    ["project_id", "text"],
    ["due_date", "date"],
    ["show_contact", "bool"],
    ["discount", "number"],
    ["vat_enabled", "bool"],
    ["vat_rate", "number"],
    ["payment_terms", "text"],
    ["notes", "text"],
  ],
};

/** Fields that are calculated or managed by the app; silently ignored if pasted. */
const MANAGED = new Set(["id", "status", "customer_id", "totals", "source_id", "po_record_id", "created_at", "updated_at"]);

/** The JSON template for one document type (placeholders and empty values). */
export function jsonTemplate(type: DocType, current: DocumentRecord): Record<string, unknown> {
  const out: Record<string, unknown> = { type };
  const customer: Record<string, string> = {};
  for (const k of CUSTOMER_FIELDS[type]) customer[k] = "";
  out["customer"] = customer;
  for (const [k, kind] of DOC_FIELDS[type]) {
    if (k === "po_label" || k === "project_label") out[k] = current[k];
    else if (k === "vat_rate") out[k] = current.vat_rate;
    else if (k === "vat_enabled") out[k] = true;
    else if (kind === "bool") out[k] = false;
    else if (kind === "number") out[k] = 0;
    else out[k] = "";
  }
  const item: Record<string, unknown> = {};
  for (const k of ITEM_FIELDS[type]) item[k] = k === "quantity" ? 1 : k === "unit_price" ? 0 : k === "unit" ? "Nos." : "";
  // Keep items right after the document details, like the form.
  const { notes, terms, payment_terms, received_by, delivered_by, discount, vat_enabled, vat_rate, ...head } = out;
  const tail = { discount, vat_enabled, vat_rate, terms, payment_terms, received_by, delivered_by, notes };
  const ordered: Record<string, unknown> = { ...head, items: [item] };
  for (const [k, v] of Object.entries(tail)) if (v !== undefined) ordered[k] = v;
  return ordered;
}

export function jsonTemplateText(type: DocType, current: DocumentRecord): string {
  return JSON.stringify(jsonTemplate(type, current), null, 2);
}

export type ImportResult =
  | { ok: true; doc: DocumentRecord; warnings: string[]; filled: number }
  | { ok: false; errors: string[] };

function isBlank(v: unknown): boolean {
  return v === undefined || v === null || (typeof v === "string" && v.trim() === "");
}

function toText(v: unknown, path: string, errors: string[]): string | null {
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (Array.isArray(v) && v.every((x) => typeof x === "string")) return v.join("\n");
  errors.push(`"${path}" must be text.`);
  return null;
}

function toNumber(v: unknown, path: string, errors: string[]): number | null {
  if (typeof v === "number" && Number.isFinite(v)) {
    if (v < 0) {
      errors.push(`"${path}" cannot be negative.`);
      return null;
    }
    return v;
  }
  if (typeof v === "string" && /^\s*-?[\d,]*\.?\d+\s*%?\s*$/.test(v)) return toNumber(num(v.replace("%", "")), path, errors);
  errors.push(`"${path}" must be a number (got ${JSON.stringify(v)}).`);
  return null;
}

function toBool(v: unknown, path: string, errors: string[]): boolean | null {
  if (typeof v === "boolean") return v;
  if (typeof v === "string") {
    const s = v.trim().toLowerCase();
    if (["true", "yes", "y", "1", "on"].includes(s)) return true;
    if (["false", "no", "n", "0", "off"].includes(s)) return false;
  }
  if (v === 1) return true;
  if (v === 0) return false;
  errors.push(`"${path}" must be true or false.`);
  return null;
}

/** Accepts yyyy-mm-dd, dd-mm-yyyy or dd/mm/yyyy; returns yyyy-mm-dd. */
function toDate(v: unknown, path: string, errors: string[]): string | null {
  const s = typeof v === "string" ? v.trim() : "";
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  let y = "", mo = "", d = "";
  if (m) [y, mo, d] = [m[1]!, m[2]!, m[3]!];
  else if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s))) [d, mo, y] = [m[1]!, m[2]!, m[3]!];
  const iso = y ? `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}` : "";
  const dt = iso ? new Date(`${iso}T00:00:00Z`) : null;
  if (!dt || Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== iso) {
    errors.push(`"${path}" must be a date like 2026-11-16 (got ${JSON.stringify(v)}).`);
    return null;
  }
  return iso;
}

/** Removes ```json fences and any text around the outermost {…} that ChatGPT may add. */
export function extractJson(text: string): string {
  let t = text.trim().replace(/^```[a-zA-Z]*\s*/, "").replace(/```\s*$/, "").trim();
  const a = t.indexOf("{");
  const b = t.lastIndexOf("}");
  if (a > 0 || (b >= 0 && b < t.length - 1)) t = a >= 0 && b > a ? t.slice(a, b + 1) : t;
  return t;
}

export function importDocumentJson(text: string, current: DocumentRecord): ImportResult {
  const type = current.type;
  if (!text.trim()) return { ok: false, errors: ["Paste the JSON first."] };
  let data: unknown;
  try {
    data = JSON.parse(extractJson(text));
  } catch (e) {
    return { ok: false, errors: [`This is not valid JSON: ${e instanceof Error ? e.message : String(e)}`] };
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return { ok: false, errors: ["The JSON must be one object { … }, as in the template."] };
  const src = data as Record<string, unknown>;
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!isBlank(src["type"])) {
    const t = String(src["type"]).trim().toLowerCase().replace(/[\s-]+/g, "_");
    const hit = DOC_TYPES.find((x) => x === t || DOC_LABEL[x].toLowerCase().replace(/\s+/g, "_") === t);
    if (hit && hit !== type) return { ok: false, errors: [`This JSON is for a ${DOC_LABEL[hit]}, but you are filling a ${DOC_LABEL[type]}. Copy the ${DOC_LABEL[type]} template instead.`] };
    if (!hit) warnings.push(`Unknown "type" value ${JSON.stringify(src["type"])} — ignored.`);
  }

  const next: DocumentRecord = { ...current, customer: { ...current.customer } };
  let filled = 0;

  // Customer
  const c = src["customer"];
  if (c !== undefined && c !== null) {
    if (typeof c !== "object" || Array.isArray(c)) errors.push(`"customer" must be an object { … }.`);
    else {
      const allowed = CUSTOMER_FIELDS[type];
      for (const [k, v] of Object.entries(c as Record<string, unknown>)) {
        if (!allowed.includes(k)) {
          warnings.push(`"customer.${k}" is not used on a ${DOC_LABEL[type]} — ignored.`);
          continue;
        }
        if (isBlank(v)) continue;
        const s = toText(v, `customer.${k}`, errors);
        if (s === null) continue;
        (next.customer as unknown as Record<string, string>)[k] = s.trim();
        filled++;
      }
      if (next.customer.company_name.trim().toLowerCase() !== current.customer.company_name.trim().toLowerCase()) next.customer_id = null;
    }
  }

  // Document fields
  const fields = new Map(DOC_FIELDS[type]);
  for (const [k, v] of Object.entries(src)) {
    if (k === "type" || k === "customer" || k === "items" || MANAGED.has(k)) continue;
    const kind = fields.get(k as keyof DocumentRecord);
    if (!kind) {
      warnings.push(`"${k}" is not used on a ${DOC_LABEL[type]} — ignored.`);
      continue;
    }
    if (isBlank(v)) continue;
    let val: unknown = null;
    if (kind === "text") val = toText(v, k, errors);
    else if (kind === "number") val = toNumber(v, k, errors);
    else if (kind === "bool") val = toBool(v, k, errors);
    else val = toDate(v, k, errors);
    if (val === null) continue;
    (next as unknown as Record<string, unknown>)[k] = typeof val === "string" && k !== "terms" && k !== "payment_terms" && k !== "notes" && k !== "delivery_address" ? val.trim() : val;
    filled++;
  }

  // Items
  const raw = src["items"];
  if (raw !== undefined && raw !== null) {
    if (!Array.isArray(raw)) errors.push(`"items" must be a list [ … ] of products.`);
    else {
      const allowed = ITEM_FIELDS[type];
      const items: LineItem[] = [];
      const ignored = new Set<string>();
      raw.forEach((r, i) => {
        const p = `items[${i + 1}]`;
        if (!r || typeof r !== "object" || Array.isArray(r)) {
          errors.push(`Product ${i + 1} must be an object { … }.`);
          return;
        }
        const o = r as Record<string, unknown>;
        for (const k of Object.keys(o)) if (!allowed.includes(k) && k !== "id" && k !== "amount") ignored.add(k);
        const item: LineItem = { id: newId(), description: "", details: "", quantity: 1, unit: "Nos.", unit_price: 0 };
        const desc = isBlank(o["description"]) ? "" : toText(o["description"], `${p}.description`, errors);
        if (!desc || !desc.trim()) {
          if (desc !== null) errors.push(`Product ${i + 1}: "description" is required.`);
        } else item.description = desc.trim();
        if (!isBlank(o["details"])) {
          const d = toText(o["details"], `${p}.details`, errors);
          if (d !== null) item.details = d;
        }
        if (isBlank(o["quantity"])) errors.push(`Product ${i + 1}: "quantity" is required.`);
        else {
          const q = toNumber(o["quantity"], `${p}.quantity`, errors);
          if (q !== null) item.quantity = q;
        }
        if (!isBlank(o["unit"])) {
          const u = toText(o["unit"], `${p}.unit`, errors);
          if (u !== null) item.unit = u.trim();
        }
        if (allowed.includes("unit_price")) {
          if (isBlank(o["unit_price"])) errors.push(`Product ${i + 1}: "unit_price" is required.`);
          else {
            const up = toNumber(o["unit_price"], `${p}.unit_price`, errors);
            if (up !== null) item.unit_price = up;
          }
        }
        items.push(item);
      });
      for (const k of ignored) warnings.push(`Product field "${k}" is not used on a ${DOC_LABEL[type]} — ignored.`);
      if (raw.length === 0) warnings.push(`"items" is empty — the current products were kept.`);
      else {
        next.items = items;
        filled++;
      }
    }
  }

  if (errors.length) return { ok: false, errors };
  if (filled === 0) return { ok: false, errors: ["Nothing to fill — every field in the JSON is empty."] };
  next.totals = computeTotals(next.items, next.discount, next.vat_enabled, next.vat_rate);
  return { ok: true, doc: next, warnings, filled };
}
