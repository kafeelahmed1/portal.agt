import type { Customer, DocumentRecord, Settings } from "./types";
import { DEFAULT_SETTINGS } from "./defaults";
import { computeTotals } from "./calc";
import { cloudRows, cloudDocument, saveCloudDocument, removeCloudDocument, currentUser, copyLocalDocuments } from "./cloud-documents";
import { validateDocument } from "./document-validation";
import { poRepository, type PoRecord } from "./po-store";

/**
 * Quotations, customers and settings stay local; invoices/DNs save to authenticated Cloud.
 * Use the backup / restore buttons in Company Settings to move data between computers.
 */

const DB_NAME = "ain-documents";
const DB_VERSION = 1;
type StoreName = "documents" | "customers" | "settings";

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("This browser cannot store data."));
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("documents")) db.createObjectStore("documents", { keyPath: "id" });
        if (!db.objectStoreNames.contains("customers")) db.createObjectStore("customers", { keyPath: "id" });
        if (!db.objectStoreNames.contains("settings")) db.createObjectStore("settings");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    // Ask the browser not to clear this data automatically.
    navigator.storage?.persist?.().catch(() => undefined);
  }
  return dbPromise;
}

function tx<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(store, mode);
        const s = t.objectStore(store);
        const req = fn(s);
        let result: T;
        if (req) req.onsuccess = () => (result = req.result);
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      }),
  );
}

/* documents */
export async function listLocalDocuments(): Promise<DocumentRecord[]> {
  const all = await tx<DocumentRecord[]>("documents", "readonly", (s) => s.getAll() as IDBRequest<DocumentRecord[]>);
  return (all ?? []).sort((a, b) => (b.updated_at || "").localeCompare(a.updated_at || ""));
}
export async function listDocuments(): Promise<DocumentRecord[]> {
  const [local, remote] = await Promise.all([listLocalDocuments(), cloudRows()]);
  const remoteIds = new Set(remote.map(r => r.id));
  return [...local.filter(d => !remoteIds.has(d.id)), ...remote.filter(r => !r.deleted_at).map(r => ({ ...(r.data as unknown as DocumentRecord), cloud_saved: true, pdf_settings: r.pdf_settings as unknown as Settings }))].sort((a,b) => b.updated_at.localeCompare(a.updated_at));
}
export async function migrateLocalDocuments() {
  const [local, remote, settings] = await Promise.all([listLocalDocuments(), cloudRows(), getSettings()]);
  const ids = new Set(remote.map(r => r.id));
  return copyLocalDocuments(local.filter(d => d.type !== "quotation" && !ids.has(d.id)), settings);
}
export async function getDocument(id: string): Promise<DocumentRecord | null> {
  const remote = await cloudDocument(id);
  if (remote !== undefined) return remote;
  const d = await tx<DocumentRecord | undefined>("documents", "readonly", (s) => s.get(id) as IDBRequest<DocumentRecord | undefined>);
  return d ?? null;
}
export async function putDocument(doc: DocumentRecord): Promise<DocumentRecord> {
  const validation = validateDocument(doc);
  if (validation) throw new Error(validation);
  if (doc.type !== "quotation") {
    if (!(await currentUser())) throw new Error("Sign in to save invoices and delivery notes.");
    const [local, remote] = await Promise.all([listLocalDocuments(), cloudRows()]);
    const ids = new Set(remote.map(r => r.id));
    if (local.some(d => d.type !== "quotation" && !ids.has(d.id))) throw new Error("Copy your existing local invoices and delivery notes from Dashboard Document History before saving. Their numbers must be reserved first.");
    return saveCloudDocument(doc, doc.pdf_settings ?? await getSettings());
  }
  const rec: DocumentRecord = {
    ...doc,
    totals: computeTotals(doc.items, doc.discount, doc.vat_enabled, doc.vat_rate),
    updated_at: new Date().toISOString(),
  };
  await tx("documents", "readwrite", (s) => s.put(rec));
  return rec;
}
export async function deleteDocument(id: string) {
  const d = await getDocument(id);
  if (d?.cloud_saved) return removeCloudDocument(id);
  if (d && d.type !== "quotation") throw new Error("Copy this document to Cloud before deleting so its number remains reserved.");
  await tx("documents", "readwrite", (s) => s.delete(id));
}

/* customers */
export async function listCustomers(): Promise<Customer[]> {
  const all = await tx<Customer[]>("customers", "readonly", (s) => s.getAll() as IDBRequest<Customer[]>);
  return (all ?? []).sort((a, b) => a.company_name.localeCompare(b.company_name));
}
export async function putCustomer(c: Customer): Promise<Customer> {
  const rec = { ...c, updated_at: new Date().toISOString() };
  await tx("customers", "readwrite", (s) => s.put(rec));
  return rec;
}
export async function deleteCustomer(id: string) {
  await tx("customers", "readwrite", (s) => s.delete(id));
}

/* settings */
export async function getSettings(): Promise<Settings> {
  const s = await tx<Settings | undefined>("settings", "readonly", (st) => st.get("company") as IDBRequest<Settings | undefined>);
  return mergeSettings(s);
}
export function mergeSettings(s: Partial<Settings> | undefined): Settings {
  return {
    ...DEFAULT_SETTINGS,
    ...(s ?? {}),
    our_trn: s?.our_trn?.trim() ? s.our_trn : DEFAULT_SETTINGS.our_trn,
    numbering: {
      quotation: { ...DEFAULT_SETTINGS.numbering.quotation, ...(s?.numbering?.quotation ?? {}) },
      delivery_note: { ...DEFAULT_SETTINGS.numbering.delivery_note, ...(s?.numbering?.delivery_note ?? {}) },
      tax_invoice: { ...DEFAULT_SETTINGS.numbering.tax_invoice, ...(s?.numbering?.tax_invoice ?? {}) },
    },
  };
}
export async function saveSettings(s: Settings) {
  await tx("settings", "readwrite", (st) => st.put(s, "company"));
}

/* backup */
export interface Backup {
  app: "ain-documents";
  version: 1;
  exported_at: string;
  settings: Settings;
  customers: Customer[];
  documents: DocumentRecord[];
  /** Saved Purchase Orders (added later; older backups do not have it). */
  po_records?: PoRecord[];
}
export async function exportBackup(): Promise<Backup> {
  const [settings, customers, documents, po_records] = await Promise.all([
    getSettings(),
    listCustomers(),
    listDocuments(),
    poRepository.list().catch(() => [] as PoRecord[]),
  ]);
  return { app: "ain-documents", version: 1, exported_at: new Date().toISOString(), settings, customers, documents, po_records };
}
export async function importBackup(data: Backup) {
  if (data?.app !== "ain-documents" || !Array.isArray(data.documents) || !Array.isArray(data.customers)) {
    throw new Error("This file is not an AIN documents backup.");
  }
  await saveSettings(mergeSettings(data.settings));
  for (const c of data.customers) await tx("customers", "readwrite", (s) => s.put(c));
  for (const d of data.documents) await tx("documents", "readwrite", (s) => s.put(d));
  if (Array.isArray(data.po_records)) await poRepository.merge(data.po_records);
}
