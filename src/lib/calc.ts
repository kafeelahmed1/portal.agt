import type { LineItem, Totals } from "./types";

export function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function num(v: unknown): number {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
}

export function lineAmount(item: Pick<LineItem, "quantity" | "unit_price">): number {
  return round2(num(item.quantity) * num(item.unit_price));
}

/** Subtotal − discount = taxable amount; VAT is charged on the taxable amount. */
export function computeTotals(
  items: Pick<LineItem, "quantity" | "unit_price">[],
  discount: number,
  vatEnabled: boolean,
  vatRate: number,
): Totals {
  const subtotal = round2(items.reduce((s, it) => s + lineAmount(it), 0));
  const disc = round2(Math.min(Math.max(num(discount), 0), subtotal));
  const taxable = round2(subtotal - disc);
  const vat = vatEnabled ? round2((taxable * num(vatRate)) / 100) : 0;
  return { subtotal, discount: disc, taxable, vat, total: round2(taxable + vat) };
}

export function formatMoney(n: number): string {
  return round2(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatQty(n: number): string {
  return num(n).toLocaleString("en-US", { maximumFractionDigits: 3 });
}

/** yyyy-mm-dd → dd-mm-yyyy (the format used on the AIN templates). */
export function formatDate(iso: string): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${m[3]!}-${m[2]!}-${m[1]!}`;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** yyyy-mm-dd → "16 November 2026" (tax invoice header). */
export function formatLongDate(iso: string): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const month = MONTHS[Number(m[2]) - 1];
  if (!month) return iso;
  return `${Number(m[3])} ${month} ${m[1]!}`;
}

export function todayISO(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const ONES = [
  "Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
  "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function below1000(n: number): string {
  const parts: string[] = [];
  const h = Math.floor(n / 100);
  const r = n % 100;
  if (h) parts.push(`${ONES[h]} Hundred`);
  if (r) {
    if (r < 20) parts.push(ONES[r]!);
    else parts.push(TENS[Math.floor(r / 10)] + (r % 10 ? ` ${ONES[r % 10]}` : ""));
  }
  return parts.join(" ");
}

export function integerToWords(n: number): string {
  n = Math.floor(Math.abs(n));
  if (n === 0) return "Zero";
  const scales: [number, string][] = [
    [1_000_000_000, "Billion"],
    [1_000_000, "Million"],
    [1_000, "Thousand"],
  ];
  const parts: string[] = [];
  for (const [value, name] of scales) {
    if (n >= value) {
      parts.push(`${below1000(Math.floor(n / value))} ${name}`);
      n %= value;
    }
  }
  if (n) parts.push(below1000(n));
  return parts.join(" ");
}

/** e.g. 3990 → "Three Thousand Nine Hundred Ninety UAE Dirhams Only." */
export function amountInWords(amount: number): string {
  const total = round2(Math.abs(amount));
  const dirhams = Math.floor(total);
  const fils = Math.round((total - dirhams) * 100);
  const unit = dirhams === 1 ? "UAE Dirham" : "UAE Dirhams";
  let s = `${integerToWords(dirhams)} ${unit}`;
  if (fils > 0) s += ` and ${integerToWords(fils)} Fils`;
  return `${s} Only.`;
}
