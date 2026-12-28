import { describe, expect, it } from "vitest";
import { amountInWords, computeTotals, formatDate, formatLongDate, formatMoney, lineAmount } from "./calc";
import { formatDocNumber } from "./numbering";

describe("document calculations", () => {
  it("amount is quantity × unit price", () => {
    expect(lineAmount({ quantity: 2, unit_price: 1550 })).toBe(3100);
  });

  it("matches the template totals: 3,800 subtotal + 5% VAT = 3,990", () => {
    const t = computeTotals(
      [
        { quantity: 2, unit_price: 1550 },
        { quantity: 2, unit_price: 350 },
      ],
      0,
      true,
      5,
    );
    expect(t).toEqual({ subtotal: 3800, discount: 0, taxable: 3800, vat: 190, total: 3990 });
  });

  it("charges VAT after the discount", () => {
    const t = computeTotals([{ quantity: 1, unit_price: 1000 }], 100, true, 5);
    expect(t.vat).toBe(45);
    expect(t.total).toBe(945);
  });

  it("adds no VAT when VAT is switched off", () => {
    expect(computeTotals([{ quantity: 3, unit_price: 10 }], 0, false, 5).total).toBe(30);
  });

  it("writes the template's amount in words", () => {
    expect(amountInWords(3990)).toBe("Three Thousand Nine Hundred Ninety UAE Dirhams Only.");
    expect(amountInWords(1250.5)).toBe("One Thousand Two Hundred Fifty UAE Dirhams and Fifty Fils Only.");
  });

  it("formats money and dates like the template", () => {
    expect(formatMoney(3100)).toBe("3,100.00");
    expect(formatDate("2026-11-18")).toBe("18-11-2026");
  });

  it("builds document numbers from the configured format", () => {
    expect(formatDocNumber("INV-{SEQ}", 7, 4, new Date(2026, 10, 18))).toBe("INV-0007");
    expect(formatDocNumber("QT-{YYYY}-{SEQ}", 12, 3, new Date(2026, 10, 18))).toBe("QT-2026-012");
  });
});

describe("tax invoice date", () => {
  it("prints the date as day month-name year", () => {
    expect(formatLongDate("2026-11-16")).toBe("16 November 2026");
  });
});
