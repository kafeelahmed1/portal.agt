import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "./defaults";

vi.mock("./cloud-documents", () => ({}));
vi.mock("./po-store", () => ({ poRepository: {} }));

import { mergeSettings } from "./store";

describe("company TRN settings", () => {
  it("uses the confirmed company TRN for new settings", () => {
    expect(DEFAULT_SETTINGS.our_trn).toBe("105587507200003");
    expect(mergeSettings(undefined).our_trn).toBe("105587507200003");
  });

  it("fills previously blank TRN without changing other saved settings", () => {
    const saved = { ...DEFAULT_SETTINGS, our_trn: "", bank_name: "Saved bank" };
    expect(mergeSettings(saved)).toEqual({ ...saved, our_trn: "105587507200003" });
  });

  it("preserves an explicitly saved replacement TRN", () => {
    expect(mergeSettings({ our_trn: "100000000000003" }).our_trn).toBe("100000000000003");
  });
});