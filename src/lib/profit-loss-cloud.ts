import { supabase } from "@/integrations/supabase/client";
import {
  listProfitLossRecords as listLegacyRecords,
  normalizeInput,
  type ProfitLossRecord,
  type ProfitLossRecordInput,
} from "./profit-loss";

const PAGE_SIZE = 500;

// Keep the original browser data as a backup. Never overwrite a shared edit or
// resurrect a deleted row when another browser imports the same legacy record.
async function importLegacyRecords(signal?: AbortSignal): Promise<void> {
  const legacy = await listLegacyRecords();
  if (!legacy.length) return;
  for (let offset = 0; offset < legacy.length; offset += PAGE_SIZE) {
    const batch = legacy.slice(offset, offset + PAGE_SIZE);
    // The database is authoritative, including deleted rows. A stale browser
    // marker must never prevent an existing local record from reaching Cloud.
    const existingRequest = supabase.from("profit_loss_records").select("id")
      .in("id", batch.map((record) => record.id));
    const { data: existing, error: readError } = await (signal ? existingRequest.abortSignal(signal) : existingRequest);
    if (readError) throw new Error(readError.message);
    const storedIds = new Set(existing.map((record) => record.id));
    const missing = batch.filter((record) => !storedIds.has(record.id));
    if (!missing.length) continue;
    const request = supabase.from("profit_loss_records").upsert(missing, { onConflict: "id", ignoreDuplicates: true });
    const { error } = await (signal ? request.abortSignal(signal) : request);
    if (error) throw new Error(error.message);
  }
}

export async function listProfitLossRecords(signal?: AbortSignal): Promise<ProfitLossRecord[]> {
  await importLegacyRecords(signal);
  const records: ProfitLossRecord[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const request = supabase.from("profit_loss_records").select("*")
      .is("deleted_at", null).order("invoice_date", { ascending: false })
      .order("id").range(offset, offset + PAGE_SIZE - 1);
    const { data, error } = await (signal ? request.abortSignal(signal) : request);
    if (error) throw new Error(error.message);
    records.push(...data);
    if (data.length < PAGE_SIZE) return records;
  }
}

export async function createProfitLossRecord(input: ProfitLossRecordInput): Promise<ProfitLossRecord> {
  const { data, error } = await supabase.from("profit_loss_records")
    .insert({ ...normalizeInput(input), id: crypto.randomUUID() }).select().single();
  if (error) throw new Error(error.message);
  return data;
}

export async function updateProfitLossRecord(id: string, input: ProfitLossRecordInput): Promise<ProfitLossRecord> {
  const { data, error } = await supabase.from("profit_loss_records")
    .update({ ...normalizeInput(input), updated_at: new Date().toISOString() })
    .eq("id", id).is("deleted_at", null).select().single();
  if (error) throw new Error(error.message);
  return data;
}

export async function deleteProfitLossRecord(id: string): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await supabase.from("profit_loss_records")
    .update({ deleted_at: now, updated_at: now }).eq("id", id).is("deleted_at", null).select("id").single();
  if (error) throw new Error(error.message);
}