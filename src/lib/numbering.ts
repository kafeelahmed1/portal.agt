/**
 * Builds a document number from a format string.
 * Tokens: {SEQ} running number (zero padded), {YYYY} year, {YY} short year, {MM} month.
 * If the format has no {SEQ}, the number is appended at the end.
 */
export function formatDocNumber(format: string, seq: number, pad: number, date: Date = new Date()): string {
  const seqStr = String(Math.max(0, Math.floor(seq))).padStart(Math.max(0, Math.min(10, pad)), "0");
  const fmt = format.includes("{SEQ}") ? format : `${format}{SEQ}`;
  return fmt
    .replaceAll("{YYYY}", String(date.getFullYear()))
    .replaceAll("{YY}", String(date.getFullYear()).slice(-2))
    .replaceAll("{MM}", String(date.getMonth() + 1).padStart(2, "0"))
    .replaceAll("{SEQ}", seqStr);
}
