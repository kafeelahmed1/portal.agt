import type { DocumentRecord } from './types';
import { formatDate } from './calc';
export function filterHistory(docs: DocumentRecord[], filters: { type: string; search: string; from: string; to: string; order: string }) {
  const s = filters.search.trim().toLowerCase();
  return docs.filter(d => d.type === filters.type && (!s || [d.number, d.customer.company_name, d.date, formatDate(d.date)].some(v => v.toLowerCase().includes(s))) && (!filters.from || d.date >= filters.from) && (!filters.to || d.date <= filters.to)).sort((a,b) => { const direction = filters.order === 'oldest' ? 1 : -1; return direction * (a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)); });
}
