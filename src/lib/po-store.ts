import { newId } from "./defaults";
import { PoDataSchema, type PoData } from "./po-schema";

/**
 * Saved Purchase Orders: the ORIGINAL extracted data, kept apart from documents.
 * Documents copy what they need and keep only `po_record_id`, so editing a document
 * never changes the PO or other documents. Stored in this browser's Local Storage;
 * every call is async behind `PoRepository` so another store can replace it later.
 */

export interface PoSource {
  file_name: string;
  file_type: string;
  file_size: number;
  /** SHA-256 of the uploaded file — finds a PO that was already extracted. */
  file_hash: string;
}

export interface PoRecord {
  id: string;
  created_at: string;
  model: string;
  source: PoSource;
  data: PoData;
}

export interface PoRepository {
  list(): Promise<PoRecord[]>;
  get(id: string): Promise<PoRecord | null>;
  findByHash(hash: string): Promise<PoRecord | null>;
  create(input: Omit<PoRecord, "id" | "created_at">): Promise<PoRecord>;
  remove(id: string): Promise<void>;
  /** Adds records from a backup file, skipping ids that already exist. */
  merge(records: PoRecord[]): Promise<number>;
}

export class PoStorageError extends Error {}

export const PO_STORAGE_KEY = "ain-po-records:v1";

function readAll(storage: Storage): PoRecord[] {
  const raw = storage.getItem(PO_STORAGE_KEY);
  if (!raw) return [];
  let arr: unknown;
  try {
    arr = JSON.parse(raw);
  } catch {
    throw new PoStorageError("Saved PO history could not be read. It was left untouched.");
  }
  if (!Array.isArray(arr)) throw new PoStorageError("Saved PO history could not be read. It was left untouched.");
  return arr.filter(isRecord);
}

function isRecord(r: unknown): r is PoRecord {
  if (!r || typeof r !== "object") return false;
  const o = r as Record<string, unknown>;
  return typeof o["id"] === "string" && typeof o["created_at"] === "string" && !!o["source"] && PoDataSchema.safeParse(o["data"]).success;
}

function writeAll(storage: Storage, records: PoRecord[]) {
  try {
    storage.setItem(PO_STORAGE_KEY, JSON.stringify(records));
  } catch (e) {
    const quota = e instanceof DOMException && (e.name === "QuotaExceededError" || e.code === 22);
    throw new PoStorageError(
      quota
        ? "Browser storage is full, so this PO was not saved. Delete old POs in PO History and try again. Your saved POs were not changed."
        : "This browser would not save the PO. Your saved POs were not changed.",
    );
  }
}

/** Every read returns fresh copies, so nothing outside can change a stored PO. */
const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export function localPoRepository(getStorage: () => Storage = () => window.localStorage): PoRepository {
  return {
    async list() {
      return copy(readAll(getStorage())).sort((a, b) => b.created_at.localeCompare(a.created_at));
    },
    async get(id) {
      const r = readAll(getStorage()).find((x) => x.id === id);
      return r ? copy(r) : null;
    },
    async findByHash(hash) {
      const r = readAll(getStorage()).find((x) => x.source.file_hash === hash);
      return r ? copy(r) : null;
    },
    async create(input) {
      const storage = getStorage();
      const all = readAll(storage);
      const rec: PoRecord = { ...copy(input), id: newId(), created_at: new Date().toISOString() };
      writeAll(storage, [...all, rec]);
      return copy(rec);
    },
    async remove(id) {
      const storage = getStorage();
      writeAll(storage, readAll(storage).filter((x) => x.id !== id));
    },
    async merge(records) {
      const storage = getStorage();
      const all = readAll(storage);
      const ids = new Set(all.map((r) => r.id));
      const add = records.filter((r) => isRecord(r) && !ids.has(r.id));
      if (add.length) writeAll(storage, [...all, ...copy(add)]);
      return add.length;
    },
  };
}

export const poRepository: PoRepository = localPoRepository();

export async function hashFile(bytes: ArrayBuffer): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}
