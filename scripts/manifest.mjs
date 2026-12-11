#!/usr/bin/env node
// Lists the R2 bucket through its S3-compatible API and writes manifest.csv,
// plus an optional per-camera summary (images, average size, typical gap).
//
// Env: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET (default wsdot-cams)
// Usage:
//   node scripts/manifest.mjs [--out manifest.csv] [--prefix mercer/2026/12/] [--heads] [--summary] [--since 24h]
//
// Without --heads, columns come from the key and the listing (no metadata
// requests): fetched_at, etag and ts_source are left blank. --heads issues one
// HEAD per object (R2 Class B operations) to fill in every column.
import { S3Client, ListObjectsV2Command, HeadObjectCommand } from "@aws-sdk/client-s3";
import { createWriteStream } from "node:fs";

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};

const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = process.env;
const bucket = process.env.R2_BUCKET ?? "wsdot-cams";
if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
  console.error("Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY (an R2 API token with read access).");
  process.exit(1);
}

const s3 = new S3Client({
  region: "auto",
  endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
});

const KEY_RE = /^([^/]+)\/\d{4}\/\d{2}\/\d{2}\/\1_(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z\.jpg$/;
function parseKey(key) {
  const m = KEY_RE.exec(key);
  if (!m) return null;
  const [, slug, y, mo, d, h, mi, s] = m;
  return { slug, capturedAt: new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +s)) };
}

function parseSince(v) {
  if (!v) return null;
  const m = /^(\d+)([hd])$/.exec(v);
  if (!m) throw new Error(`--since takes e.g. 24h or 7d, got ${v}`);
  return new Date(Date.now() - +m[1] * (m[2] === "h" ? 3600e3 : 86400e3));
}

async function* listAll(prefix) {
  let ContinuationToken;
  do {
    const page = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken }));
    for (const o of page.Contents ?? []) yield o;
    ContinuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (ContinuationToken);
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  }));
  return out;
}

const csv = (v) => (v == null ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));

const since = parseSince(opt("since"));
const rows = [];
for await (const o of listAll(opt("prefix", ""))) {
  const parsed = parseKey(o.Key);
  if (!parsed) continue;
  if (since && parsed.capturedAt < since) continue;
  rows.push({ key: o.Key, slug: parsed.slug, captured_at: parsed.capturedAt.toISOString(), bytes: o.Size });
}

if (flag("heads")) {
  await mapLimit(rows, 16, async (r) => {
    const h = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: r.key }));
    const m = h.Metadata ?? {};
    Object.assign(r, { camera_id: m.camera_id, fetched_at: m.fetched_at, etag: m.etag, ts_source: m.ts_source });
  });
}

const cols = ["key", "slug", "camera_id", "captured_at", "fetched_at", "bytes", "etag", "ts_source"];
const outPath = opt("out", "manifest.csv");
const out = createWriteStream(outPath);
out.write(cols.join(",") + "\n");
for (const r of rows) out.write(cols.map((c) => csv(r[c])).join(",") + "\n");
await new Promise((res) => out.end(res));
console.error(`Wrote ${rows.length} rows to ${outPath}`);

if (flag("summary")) {
  const bySlug = new Map();
  for (const r of rows) {
    if (!bySlug.has(r.slug)) bySlug.set(r.slug, []);
    bySlug.get(r.slug).push(r);
  }
  const median = (xs) => {
    if (!xs.length) return null;
    const s = [...xs].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  };
  let totalBytes = 0;
  console.log("slug,images,avg_kb,median_gap_s,first,last");
  for (const [slug, rs] of [...bySlug].sort()) {
    rs.sort((a, b) => a.captured_at.localeCompare(b.captured_at));
    const bytes = rs.reduce((s, r) => s + r.bytes, 0);
    totalBytes += bytes;
    const gaps = rs.slice(1).map((r, i) => (Date.parse(r.captured_at) - Date.parse(rs[i].captured_at)) / 1000);
    console.log([slug, rs.length, (bytes / rs.length / 1024).toFixed(1), median(gaps) ?? "", rs[0].captured_at, rs.at(-1).captured_at].join(","));
  }
  if (rows.length) {
    const first = Math.min(...rows.map((r) => Date.parse(r.captured_at)));
    const last = Math.max(...rows.map((r) => Date.parse(r.captured_at)));
    const days = Math.max((last - first) / 86400e3, 1 / 24);
    console.log(`# ${rows.length} images, ${(totalBytes / 1e9).toFixed(3)} GB over ${days.toFixed(2)} days -> about ${((totalBytes / days) * 365 / 1e9).toFixed(1)} GB a year at this rate`);
  }
}
