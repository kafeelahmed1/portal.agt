import { describe, expect, it } from "vitest";
import { blankDocument, DEFAULT_SETTINGS } from "./defaults";
import { applyPoToDocument } from "./po-map";
import { parsePoJson, type PoData } from "./po-schema";
import { localPoRepository, PO_STORAGE_KEY } from "./po-store";
import { computeTotals } from "./calc";
import type { DocType } from "./types";

const doc = (t: DocType) => ({ ...blankDocument(t, DEFAULT_SETTINGS), number: "X-0001" });

const RAW = JSON.stringify({
  po_number: "PO-7788-001",
  po_date: "2026-11-15",
  customer: { company_name: "Gulf Star Contracting LLC", trn: "100222333400003", address: "Al Quoz 3, Dubai" },
  items: [
    { item_code: "PVC20", description: "PVC Conduit 20mm", quantity: 100, unit: "Nos.", unit_price: 4.5 },
    { description: "Copper Cable 2.5mm2", quantity: 5, unit: "Roll", unit_price: "180.00" },
  ],
  vat_rate: 5,
  subtotal: 1350,
  grand_total: 9999,
});

function po(): PoData {
  const r = parsePoJson(RAW);
  if (!r.ok) throw new Error(r.error);
  return r.data;
}

/** In-memory Storage that can be told to run out of space. */
function memoryStorage(full = { on: false }): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => m.get(k) ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => {
      if (full.on) throw new DOMException("full", "QuotaExceededError");
      m.set(k, v);
    },
  };
}

describe("Purchase Order import", () => {
  it("rejects invalid or structureless AI answers instead of filling anything", () => {
    expect(parsePoJson("not json").ok).toBe(false);
    expect(parsePoJson('{"po_number":"1"}').ok).toBe(false);
    expect(parsePoJson('{"customer":{},"items":[{"quantity":"abc"}]}').ok).toBe(false);
  });

  it("one saved PO fills Quotation, Delivery Note and Tax Invoice with all its products", () => {
    const data = po();
    for (const t of ["quotation", "delivery_note", "tax_invoice"] as const) {
      const res = applyPoToDocument(data, "po-1", doc(t));
      expect(res.ok).toBe(true);
      if (!res.ok) continue;
      expect(res.doc.type).toBe(t);
      expect(res.doc.po_record_id).toBe("po-1");
      expect(res.doc.customer.company_name).toBe("Gulf Star Contracting LLC");
      expect(res.doc.reference).toBe("PO-7788-001");
      expect(res.doc.items.map((i) => i.description)).toEqual(["PVC Conduit 20mm", "Copper Cable 2.5mm2"]);
      expect(res.doc.items.map((i) => i.quantity)).toEqual([100, 5]);
    }
  });

  it("delivery notes take no prices or buyer TRN from the PO", () => {
    const res = applyPoToDocument(po(), "po-1", doc("delivery_note"));
    if (!res.ok) throw new Error("import failed");
    expect(res.doc.customer.trn).toBe("");
    expect(res.doc.items.every((i) => i.unit_price === 0)).toBe(true);
  });

  it("totals come from the existing calculation, and a different PO total only warns", () => {
    const res = applyPoToDocument(po(), "po-1", doc("tax_invoice"));
    if (!res.ok) throw new Error("import failed");
    const t = computeTotals(res.doc.items, res.doc.discount, res.doc.vat_enabled, res.doc.vat_rate);
    expect(t.subtotal).toBe(1350);
    expect(t.total).toBe(1417.5);
    expect(res.warnings.some((w) => w.includes("grand total"))).toBe(true);
  });

  it("editing a filled document never changes the saved PO", async () => {
    const repo = localPoRepository(() => storage);
    const storage = memoryStorage();
    const rec = await repo.create({ model: "m", source: { file_name: "po.png", file_type: "image/png", file_size: 1, file_hash: "h1" }, data: po() });
    const fromRepo = await repo.get(rec.id);
    const res = applyPoToDocument(fromRepo!.data, rec.id, doc("quotation"));
    if (!res.ok) throw new Error("import failed");
    res.doc.items[0]!.description = "Edited";
    res.doc.customer.company_name = "Edited";
    fromRepo!.data.items[0]!.description = "Edited too";
    const again = await repo.get(rec.id);
    expect(again!.data.items[0]!.description).toBe("PVC Conduit 20mm");
    expect(again!.data.customer.company_name).toBe("Gulf Star Contracting LLC");
  });

  it("saved POs get unique ids, survive a reload and are found again by file", async () => {
    const storage = memoryStorage();
    const src = (h: string) => ({ file_name: "po.png", file_type: "image/png", file_size: 1, file_hash: h });
    const a = await localPoRepository(() => storage).create({ model: "m", source: src("h1"), data: po() });
    const b = await localPoRepository(() => storage).create({ model: "m", source: src("h2"), data: po() });
    expect(a.id).not.toBe(b.id);
    const reopened = localPoRepository(() => storage);
    expect((await reopened.list()).length).toBe(2);
    expect((await reopened.findByHash("h1"))?.id).toBe(a.id);
  });

  it("a full browser storage keeps existing POs and reports the problem", async () => {
    const full = { on: false };
    const storage = memoryStorage(full);
    const repo = localPoRepository(() => storage);
    await repo.create({ model: "m", source: { file_name: "a", file_type: "image/png", file_size: 1, file_hash: "h1" }, data: po() });
    const before = storage.getItem(PO_STORAGE_KEY);
    full.on = true;
    await expect(repo.create({ model: "m", source: { file_name: "b", file_type: "image/png", file_size: 1, file_hash: "h2" }, data: po() })).rejects.toThrow(/storage is full/);
    expect(storage.getItem(PO_STORAGE_KEY)).toBe(before);
    expect((await repo.list()).length).toBe(1);
  });
});
