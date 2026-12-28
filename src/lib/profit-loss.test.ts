import { beforeEach, describe, expect, it } from "vitest";
import {
  PROFIT_LOSS_STORAGE_KEY,
  calculateProfitLoss,
  createProfitLossRecord,
  deleteProfitLossRecord,
  filterProfitLossByPeriod,
  listProfitLossRecords,
  searchProfitLossRecords,
  summarizeProfitLoss,
  updateProfitLossRecord,
  type ProfitLossRecord,
  type ProfitLossRecordInput,
} from "./profit-loss";

function record(overrides: Partial<ProfitLossRecord> = {}): ProfitLossRecord {
  return {
    id: "record-1",
    customer_name: "Example Customer",
    invoice_number: "INV-001",
    po_number: "PO-001",
    invoice_date: "2026-01-15",
    invoice_amount: 1000,
    costs: [500, 200, 100],
    created_at: "2026-01-15T00:00:00.000Z",
    updated_at: "2026-01-15T00:00:00.000Z",
    ...overrides,
  };
}

function input(overrides: Partial<ProfitLossRecordInput> = {}): ProfitLossRecordInput {
  return {
    customer_name: "Example Customer",
    invoice_number: "INV-001",
    po_number: "PO-001",
    invoice_date: "2026-01-15",
    invoice_amount: 1000,
    costs: [500, 200, 100],
    ...overrides,
  };
}

describe("Profit & Loss calculations", () => {
  it("calculates VAT as exactly 5% of the cost subtotal", () => {
    expect(calculateProfitLoss(1000, [500, 200, 100]).vat).toBe(40);
  });

  it("calculates total cost including VAT and the example profit and margin", () => {
    const result = calculateProfitLoss(1000, [500, 200, 100]);
    expect(result.subtotal).toBe(800);
    expect(result.totalCost).toBe(840);
    expect(result.profit).toBe(160);
    expect(result.margin).toBe(16);
  });

  it("keeps profit and margin negative when costs exceed the invoice amount", () => {
    const result = calculateProfitLoss(700, [500, 200, 100]);
    expect(result.profit).toBe(-140);
    expect(result.margin).toBe(-20);
  });

  it("displays zero margin when invoice amount is zero", () => {
    expect(calculateProfitLoss(0, [100, 0, 0]).margin).toBe(0);
  });

  it("does not round intermediate calculations", () => {
    const result = calculateProfitLoss(100, [0.01, 0.02, 0.03]);
    expect(result.subtotal).toBeCloseTo(0.06, 12);
    expect(result.vat).toBeCloseTo(0.003, 12);
    expect(result.totalCost).toBeCloseTo(0.063, 12);
  });

  it("calculates zero overall margin when total invoice amount is zero", () => {
    const summary = summarizeProfitLoss([record({ invoice_amount: 0, costs: [100, 0, 0] })]);
    expect(summary.profit).toBe(-105);
    expect(summary.margin).toBe(0);
  });

  it("calculates overall margin from total profit divided by total invoice amount", () => {
    const summary = summarizeProfitLoss([
      record({ id: "one", invoice_amount: 1000, costs: [500, 200, 100] }),
      record({ id: "two", invoice_amount: 2000, costs: [1000, 500, 100] }),
    ]);
    expect(summary.invoiceAmount).toBe(3000);
    expect(summary.subtotal).toBe(2400);
    expect(summary.vat).toBe(120);
    expect(summary.totalCost).toBe(2520);
    expect(summary.profit).toBe(480);
    expect(summary.margin).toBe(16);
  });
});

describe("Profit & Loss filtering", () => {
  const records = [
    record({ id: "jan", invoice_date: "2026-01-15", customer_name: "Alpha" }),
    record({ id: "feb", invoice_date: "2026-02-01", customer_name: "Beta", invoice_number: "INV-200" }),
    record({ id: "last-year", invoice_date: "2025-01-31", po_number: "PO-OLD" }),
  ];

  it("excludes records from other months and years", () => {
    expect(filterProfitLossByPeriod(records, "2026-01").map((item) => item.id)).toEqual(["jan"]);
  });

  it("aggregates every historical record in All Time", () => {
    expect(filterProfitLossByPeriod(records, "all")).toHaveLength(3);
    expect(summarizeProfitLoss(filterProfitLossByPeriod(records, "all")).invoiceAmount).toBe(3000);
  });

  it("searches customer, invoice number and PO number", () => {
    expect(searchProfitLossRecords(records, "alpha").map((item) => item.id)).toEqual(["jan"]);
    expect(searchProfitLossRecords(records, "inv-200").map((item) => item.id)).toEqual(["feb"]);
    expect(searchProfitLossRecords(records, "po-old").map((item) => item.id)).toEqual(["last-year"]);
  });
});

describe("Profit & Loss browser persistence", () => {
  beforeEach(() => localStorage.clear());

  it("persists add, refresh, edit and confirmed-delete operations in the separate storage key", async () => {
    const created = await createProfitLossRecord(input());
    expect(localStorage.getItem(PROFIT_LOSS_STORAGE_KEY)).toContain("INV-001");
    expect(await listProfitLossRecords()).toHaveLength(1);

    const updated = await updateProfitLossRecord(created.id, input({ invoice_amount: 1200, costs: [100, 200, 300, 50] }));
    expect(updated.created_at).toBe(created.created_at);
    expect(updated.invoice_amount).toBe(1200);
    expect(updated.costs).toEqual([100, 200, 300, 50]);
    expect((await listProfitLossRecords())[0]?.invoice_amount).toBe(1200);

    await deleteProfitLossRecord(created.id);
    expect(await listProfitLossRecords()).toEqual([]);
  });
});
