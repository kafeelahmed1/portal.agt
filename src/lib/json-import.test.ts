import { describe, expect, it } from "vitest";
import { blankDocument, DEFAULT_SETTINGS } from "./defaults";
import { importDocumentJson, jsonTemplate } from "./json-import";
import type { DocType } from "./types";

const doc = (t: DocType) => ({ ...blankDocument(t, DEFAULT_SETTINGS), number: "X-0001" });

describe("AI JSON import", () => {
  it("each document type gets its own template with its own fields", () => {
    const q = jsonTemplate("quotation", doc("quotation"));
    const dn = jsonTemplate("delivery_note", doc("delivery_note"));
    const inv = jsonTemplate("tax_invoice", doc("tax_invoice"));
    expect(q["type"]).toBe("quotation");
    expect(q).toHaveProperty("validity");
    expect(dn).toHaveProperty("delivery_address");
    expect(dn).not.toHaveProperty("vat_rate");
    expect((dn["items"] as Record<string, unknown>[])[0]).not.toHaveProperty("unit_price");
    expect(inv).toHaveProperty("project_id");
    expect(inv["po_label"]).toBe("Purchase Order Reference");
  });

  it("fills customer and any number of products, and recalculates totals with VAT", () => {
    const json = JSON.stringify({
      type: "tax_invoice",
      customer: { company_name: "AG Engineering", trn: "100512657600003" },
      items: [
        { description: "Cable", quantity: 2, unit: "Roll", unit_price: 1550 },
        { description: "Switch", quantity: "2", unit_price: "350.00" },
        { description: "Gloves", quantity: 0, unit_price: 0 },
      ],
    });
    const r = importDocumentJson(json, doc("tax_invoice"));
    if (!r.ok) throw new Error(r.errors.join());
    expect(r.doc.customer.company_name).toBe("AG Engineering");
    expect(r.doc.items).toHaveLength(3);
    expect(r.doc.totals).toEqual({ subtotal: 3800, discount: 0, taxable: 3800, vat: 190, total: 3990 });
  });

  it("keeps existing values for fields that are empty or missing in the JSON", () => {
    const current = { ...doc("quotation"), notes: "Keep me", customer: { ...doc("quotation").customer, phone: "050 111" } };
    const r = importDocumentJson('{"number":"","notes":"","customer":{"company_name":"ACME","phone":""}}', current);
    if (!r.ok) throw new Error(r.errors.join());
    expect(r.doc.number).toBe("X-0001");
    expect(r.doc.notes).toBe("Keep me");
    expect(r.doc.customer.phone).toBe("050 111");
    expect(r.doc.items).toEqual(current.items);
  });

  it("refuses JSON made for a different document type", () => {
    const r = importDocumentJson('{"type":"quotation","customer":{"company_name":"A"}}', doc("delivery_note"));
    expect(r.ok).toBe(false);
  });

  it("reports products without a description or with a bad price", () => {
    const r = importDocumentJson('{"items":[{"description":"","quantity":1,"unit_price":5},{"description":"B","quantity":1,"unit_price":"abc"}]}', doc("quotation"));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toHaveLength(2);
  });

  it("reports invalid JSON and accepts ChatGPT code fences", () => {
    expect(importDocumentJson("{ not json", doc("quotation")).ok).toBe(false);
    const r = importDocumentJson('Here you go:\n```json\n{"customer":{"company_name":"ACME"},"date":"16/11/2026"}\n```', doc("quotation"));
    if (!r.ok) throw new Error(r.errors.join());
    expect(r.doc.date).toBe("2026-11-16");
  });
});
