const pad = (n: number, w = 2) => String(n).padStart(w, "0");

/**
 * Object key for one image:
 *   {slug}/{YYYY}/{MM}/{DD}/{slug}_{YYYYMMDD}T{HHMMSS}Z.jpg   (UTC)
 * The same image (same capture time) always maps to the same key, which is
 * what makes `head(key)` a duplicate check.
 */
export function buildKey(slug: string, capturedAt: Date): string {
  const y = capturedAt.getUTCFullYear();
  const mo = pad(capturedAt.getUTCMonth() + 1);
  const d = pad(capturedAt.getUTCDate());
  const hms = pad(capturedAt.getUTCHours()) + pad(capturedAt.getUTCMinutes()) + pad(capturedAt.getUTCSeconds());
  return `${slug}/${y}/${mo}/${d}/${slug}_${y}${mo}${d}T${hms}Z.jpg`;
}

export type TimestampSource = "last_modified" | "fetch";

/**
 * Capture time from the Last-Modified header; falls back to the fetch time
 * when the header is missing or unparseable.
 */
export function captureTime(lastModified: string | null, fetchedAt: Date): { at: Date; source: TimestampSource } {
  if (lastModified) {
    const ms = Date.parse(lastModified);
    if (!Number.isNaN(ms)) return { at: new Date(ms), source: "last_modified" };
  }
  return { at: fetchedAt, source: "fetch" };
}
