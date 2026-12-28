import { z } from "zod";

export const PROFIT_LOSS_STORAGE_KEY = "ain_profit_loss_records";
export const PROFIT_LOSS_VAT_RATE = 0.05;

export interface ProfitLossRecord {
  id: string;
  customer_name: string;
  invoice_number: string;
  po_number: string;
  invoice_date: string;
  invoice_amount: number;
  costs: number[];
  created_at: string;
  updated_at: string;
}

export interface ProfitLossRecordInput {
  customer_name: string;
  invoice_number: string;
  po_number: string;
  invoice_date: string;
  invoice_amount: number;
  costs: number[];
}

export interface ProfitLossCalculation {
  subtotal: number;
  vat: number;
  totalCost: number;
  profit: number;
  margin: number;
}

export interface ProfitLossSummary {
  invoiceAmount: number;
  subtotal: number;
  vat: number;
  totalCost: number;
  profit: number;
  margin: number;
}

const recordSchema = z.object({
  id: z.string().min(1),
  customer_name: z.string().min(1),
  invoice_number: z.string().min(1),
  po_number: z.string(),
  invoice_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  invoice_amount: z.number().finite().nonnegative(),
  costs: z.array(z.number().finite().nonnegative()).min(3),
  created_at: z.string().min(1),
  updated_at: z.string().min(1),
});

const moneyFormatter = new Intl.NumberFormat("en-AE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatMoney(value: number): string {
  const safeValue = Object.is(value, -0) ? 0 : value;
  return `${safeValue < 0 ? "−" : ""}AED ${moneyFormatter.format(Math.abs(safeValue))}`;
}

export function formatPercent(value: number): string {
  const safeValue = Object.is(value, -0) ? 0 : value;
  return `${safeValue.toFixed(2)}%`;
}

export function todayDateKey(now = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function currentMonthKey(now = new Date()): string {
  return todayDateKey(now).slice(0, 7);
}

export function formatMonth(month: string): string {
  if (month === "all") return "All Time";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return month;
  return new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${month}-01T00:00:00Z`),
  );
}

export function calculateProfitLoss(invoiceAmount: number, costs: readonly number[]): ProfitLossCalculation {
  const subtotal = costs.reduce((sum, cost) => sum + cost, 0);
  const vat = subtotal * PROFIT_LOSS_VAT_RATE;
  const totalCost = subtotal + vat;
  const profit = invoiceAmount - totalCost;
  const margin = invoiceAmount === 0 ? 0 : (profit / invoiceAmount) * 100;
  return { subtotal, vat, totalCost, profit, margin };
}

export function calculateRecord(record: Pick<ProfitLossRecord, "invoice_amount" | "costs">): ProfitLossCalculation {
  return calculateProfitLoss(record.invoice_amount, record.costs);
}

export function summarizeProfitLoss(records: readonly ProfitLossRecord[]): ProfitLossSummary {
  return records.reduce<ProfitLossSummary>(
    (summary, record) => {
      const calculation = calculateRecord(record);
      const invoiceAmount = summary.invoiceAmount + record.invoice_amount;
      const subtotal = summary.subtotal + calculation.subtotal;
      const vat = summary.vat + calculation.vat;
      const totalCost = summary.totalCost + calculation.totalCost;
      const profit = summary.profit + calculation.profit;
      return {
        invoiceAmount,
        subtotal,
        vat,
        totalCost,
        profit,
        margin: invoiceAmount === 0 ? 0 : (profit / invoiceAmount) * 100,
      };
    },
    { invoiceAmount: 0, subtotal: 0, vat: 0, totalCost: 0, profit: 0, margin: 0 },
  );
}

export function filterProfitLossByPeriod(records: readonly ProfitLossRecord[], period: string): ProfitLossRecord[] {
  if (period === "all") return [...records];
  return records.filter((record) => record.invoice_date.startsWith(`${period}-`));
}

export function searchProfitLossRecords(records: readonly ProfitLossRecord[], query: string): ProfitLossRecord[] {
  const normalized = query.trim().toLocaleLowerCase();
  if (!normalized) return [...records];
  return records.filter((record) =>
    [record.customer_name, record.invoice_number, record.po_number].some((value) =>
      value.toLocaleLowerCase().includes(normalized),
    ),
  );
}

function isValidDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}

export function normalizeInput(input: ProfitLossRecordInput): ProfitLossRecordInput {
  const customerName = input.customer_name.trim();
  const invoiceNumber = input.invoice_number.trim();
  if (!customerName) throw new Error("Enter the customer name.");
  if (!invoiceNumber) throw new Error("Enter the invoice number.");
  if (!isValidDateKey(input.invoice_date)) throw new Error("Enter a valid invoice date.");
  if (!Number.isFinite(input.invoice_amount) || input.invoice_amount < 0) {
    throw new Error("Invoice amount must be zero or greater.");
  }
  if (input.costs.length < 3 || input.costs.some((cost) => !Number.isFinite(cost) || cost < 0)) {
    throw new Error("Costs must be zero or greater, with at least three cost fields.");
  }
  return {
    customer_name: customerName,
    invoice_number: invoiceNumber,
    po_number: input.po_number.trim(),
    invoice_date: input.invoice_date,
    invoice_amount: input.invoice_amount,
    costs: [...input.costs],
  };
}

function readRecords(): ProfitLossRecord[] {
  const raw = globalThis.localStorage.getItem(PROFIT_LOSS_STORAGE_KEY);
  if (!raw) return [];
  try {
    return z.array(recordSchema).parse(JSON.parse(raw));
  } catch {
    throw new Error("Saved Profit & Loss records could not be read. Your existing data has not been changed.");
  }
}

function writeRecords(records: ProfitLossRecord[]): void {
  globalThis.localStorage.setItem(PROFIT_LOSS_STORAGE_KEY, JSON.stringify(records));
}

function sortRecords(records: ProfitLossRecord[]): ProfitLossRecord[] {
  return records.sort(
    (a, b) => b.invoice_date.localeCompare(a.invoice_date) || b.created_at.localeCompare(a.created_at),
  );
}

export async function listProfitLossRecords(): Promise<ProfitLossRecord[]> {
  return sortRecords(readRecords());
}

export async function createProfitLossRecord(input: ProfitLossRecordInput): Promise<ProfitLossRecord> {
  const normalized = normalizeInput(input);
  const now = new Date().toISOString();
  const record: ProfitLossRecord = {
    ...normalized,
    id: globalThis.crypto?.randomUUID?.() ?? `pl-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    created_at: now,
    updated_at: now,
  };
  const records = readRecords();
  records.push(record);
  writeRecords(records);
  return record;
}

export async function updateProfitLossRecord(id: string, input: ProfitLossRecordInput): Promise<ProfitLossRecord> {
  const records = readRecords();
  const index = records.findIndex((record) => record.id === id);
  if (index < 0) throw new Error("This Profit & Loss record no longer exists.");
  const existing = records[index];
  if (!existing) throw new Error("This Profit & Loss record no longer exists.");
  const record: ProfitLossRecord = {
    ...normalizeInput(input),
    id,
    created_at: existing.created_at,
    updated_at: new Date().toISOString(),
  };
  records[index] = record;
  writeRecords(records);
  return record;
}

export async function deleteProfitLossRecord(id: string): Promise<void> {
  const records = readRecords();
  const remaining = records.filter((record) => record.id !== id);
  if (remaining.length === records.length) throw new Error("This Profit & Loss record no longer exists.");
  writeRecords(remaining);
}
