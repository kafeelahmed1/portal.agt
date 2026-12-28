import { describe, expect, it } from "vitest";
import { deriveDocument } from "./derive";
import { blankDocument, DEFAULT_SETTINGS } from "./defaults";

describe("creating documents from a quotation", () => {
  it("copies customer and products and links the quotation number", () => {
    const q = blankDocument("quotation", DEFAULT_SETTINGS);
    q.number = "31X33";
    q.customer.company_name = "AG ENGINEERING";
    q.items = [{ id: "a", description: "Hose reel", details: "", quantity: 2, unit: "Nos.", unit_price: 1550 }];
    const inv = deriveDocument(q, "tax_invoice", DEFAULT_SETTINGS);
    expect(inv.type).toBe("tax_invoice");
    expect(inv.quotation_ref).toBe("31X33");
    expect(inv.customer.company_name).toBe("AG ENGINEERING");
    expect(inv.items[0]!.unit_price).toBe(1550);
    expect(inv.items[0]!.id).not.toBe("a");
    expect(inv.id).not.toBe(q.id);
    expect(inv.status).toBe("draft");
  });
});

describe("tax invoice reference bar", () => {
  it("starts with the titles Purchase Order Reference and Project ID", () => {
    const inv = blankDocument("tax_invoice", DEFAULT_SETTINGS);
    expect(inv.po_label).toBe("Purchase Order Reference");
    expect(inv.project_label).toBe("Project ID");
  });
  it("keeps renamed titles when an invoice is duplicated", () => {
    const inv = blankDocument("tax_invoice", DEFAULT_SETTINGS);
    inv.po_label = "LPO No.";
    inv.project_label = "Site";
    inv.project_id = "727249";
    const copy = deriveDocument(inv, "tax_invoice", DEFAULT_SETTINGS);
    expect([copy.po_label, copy.project_label, copy.project_id]).toEqual(["LPO No.", "Site", "727249"]);
  });
});
