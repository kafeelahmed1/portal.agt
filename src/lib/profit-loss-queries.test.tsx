import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { useProfitLossRecords } from "./profit-loss-queries";

const mocks = vi.hoisted(() => ({
  account: { user: { id: "owner" }, access: { status: "approved", isOwner: true } },
  list: vi.fn(),
}));
vi.mock("@/components/app/AccountControls", () => ({ useAccount: () => mocks.account }));
vi.mock("./profit-loss-cloud", () => ({
  listProfitLossRecords: mocks.list, createProfitLossRecord: vi.fn(),
  updateProfitLossRecord: vi.fn(), deleteProfitLossRecord: vi.fn(),
}));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderHook(() => useProfitLossRecords(), {
    wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
}

describe("financial dashboard membership access", () => {
  it.each([
    { id: "owner", isOwner: true },
    { id: "approved-member", isOwner: false },
  ])("shows the same shared data to $id", async ({ id, isOwner }) => {
    mocks.account = { user: { id }, access: { status: "approved", isOwner } };
    const shared = [{ id: "finance-1", invoice_amount: 1000, costs: [500, 200, 100] }];
    mocks.list.mockResolvedValue(shared);
    const { result } = mount();
    await waitFor(() => expect(result.current.data).toEqual(shared));
    expect(mocks.list).toHaveBeenCalledOnce();
  });

  it.each(["pending", "rejected", "revoked"])("does not load financial data for %s members", async (status) => {
    mocks.account = { user: { id: "restricted-member" }, access: { status, isOwner: false } };
    const { result } = mount();
    expect(result.current.fetchStatus).toBe("idle");
    expect(result.current.data).toBeUndefined();
    expect(mocks.list).not.toHaveBeenCalled();
  });
});