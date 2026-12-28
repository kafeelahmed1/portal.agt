import { beforeEach, describe, expect, it, vi } from "vitest";
import { PROFIT_LOSS_STORAGE_KEY } from "./profit-loss";
import { createProfitLossRecord, listProfitLossRecords } from "./profit-loss-cloud";

const mocks = vi.hoisted(() => {
  const result = { data: [] as unknown[], error: null as null | { message: string } };
  const existingResult = { data: [] as { id: string }[], error: null as null | { message: string } };
  const existingChain = {
    abortSignal: vi.fn(),
    then: (resolve: (value: typeof existingResult) => unknown) => Promise.resolve(existingResult).then(resolve),
  };
  const chain = {
    select: vi.fn(), is: vi.fn(), order: vi.fn(), range: vi.fn(), in: vi.fn(),
    upsert: vi.fn(), insert: vi.fn(), single: vi.fn(), abortSignal: vi.fn(),
    then: (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve),
  };
  return { chain, result, existingResult, existingChain, from: vi.fn() };
});
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: mocks.from } }));

const record = {
  id: "shared-record", customer_name: "Shared Customer", invoice_number: "SHARED-001",
  po_number: "", invoice_date: "2026-12-02", invoice_amount: 1000, costs: [500, 200, 100],
  created_at: "2026-12-02T00:00:00Z", updated_at: "2026-12-02T00:00:00Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mocks.result.data = [record];
  mocks.result.error = null;
  mocks.existingResult.data = [];
  mocks.existingResult.error = null;
  mocks.from.mockReturnValue(mocks.chain);
  Object.values(mocks.chain).forEach((method) => {
    if (vi.isMockFunction(method)) method.mockReturnValue(mocks.chain);
  });
  mocks.chain.in.mockReturnValue(mocks.existingChain);
  mocks.existingChain.abortSignal.mockReturnValue(mocks.existingChain);
});

describe("shared Cloud financial records", () => {
  it("reads the workspace records rather than a browser-only or creator-filtered list", async () => {
    expect(await listProfitLossRecords()).toEqual([record]);
    expect(mocks.from).toHaveBeenCalledWith("profit_loss_records");
    expect(mocks.chain.is).toHaveBeenCalledWith("deleted_at", null);
    expect(mocks.chain.range).toHaveBeenCalledWith(0, 499);
  });

  it("imports existing browser data once without overwriting shared edits or deleting the backup", async () => {
    localStorage.setItem(PROFIT_LOSS_STORAGE_KEY, JSON.stringify([record]));
    await listProfitLossRecords();
    mocks.existingResult.data = [{ id: record.id }];
    await listProfitLossRecords();
    expect(mocks.chain.upsert).toHaveBeenCalledExactlyOnceWith([record], { onConflict: "id", ignoreDuplicates: true });
    expect(JSON.parse(localStorage.getItem(PROFIT_LOSS_STORAGE_KEY) ?? "[]")).toEqual([record]);
  });

  it("uploads missing records even when the browser claims they were previously imported", async () => {
    localStorage.setItem(PROFIT_LOSS_STORAGE_KEY, JSON.stringify([record]));
    localStorage.setItem("ain_profit_loss_cloud_imported_ids", JSON.stringify([record.id]));
    await listProfitLossRecords();
    expect(mocks.chain.upsert).toHaveBeenCalledExactlyOnceWith([record], { onConflict: "id", ignoreDuplicates: true });
  });

  it("does not overwrite or resurrect records already present in the database", async () => {
    localStorage.setItem(PROFIT_LOSS_STORAGE_KEY, JSON.stringify([record]));
    mocks.existingResult.data = [{ id: record.id }];
    await listProfitLossRecords();
    expect(mocks.chain.in).toHaveBeenCalledWith("id", [record.id]);
    expect(mocks.chain.upsert).not.toHaveBeenCalled();
  });

  it("does not mark legacy records imported when Cloud access is denied", async () => {
    localStorage.setItem(PROFIT_LOSS_STORAGE_KEY, JSON.stringify([record]));
    mocks.result.error = { message: "permission denied" };
    await expect(listProfitLossRecords()).rejects.toThrow("permission denied");
    expect(localStorage.getItem("ain_profit_loss_cloud_imported_ids")).toBeNull();
  });

  it("saves new records in Cloud rather than adding browser-only data", async () => {
    const input = { customer_name: "Shared Customer", invoice_number: "SHARED-002", po_number: "",
      invoice_date: "2026-12-02", invoice_amount: 1000, costs: [500, 200, 100] };
    await createProfitLossRecord(input);
    expect(mocks.chain.insert).toHaveBeenCalledWith(expect.objectContaining(input));
    expect(localStorage.getItem(PROFIT_LOSS_STORAGE_KEY)).toBeNull();
  });
});