import type { Camera } from "./cameras";
import { buildKey, captureTime } from "./keys";

export type Outcome = "saved" | "duplicate" | "http_error" | "not_image" | "fetch_error";

export interface CameraResult {
  slug: string;
  outcome: Outcome;
  bytes?: number;
  ms: number;
  key?: string;
  status?: number;
  error?: string;
}

export interface CollectOptions {
  bucket: R2Bucket;
  cameras: Camera[];
  userAgent: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
  now?: () => Date;
}

const DEFAULT_TIMEOUT_MS = 20_000;

/** Fetch and store one camera's current image. Never throws. */
export async function collectCamera(camera: Camera, opts: CollectOptions): Promise<CameraResult> {
  const fetchFn = opts.fetchFn ?? fetch;
  const now = opts.now ?? (() => new Date());
  const started = Date.now();
  const done = (r: Omit<CameraResult, "slug" | "ms">): CameraResult => ({ slug: camera.slug, ms: Date.now() - started, ...r });

  let res: Response;
  const fetchedAt = now();
  try {
    res = await fetchFn(camera.url, {
      // WSDOT sends no Cache-Control, so Cloudflare would otherwise cache each
      // image for up to 2 hours per data centre and most runs would see a stale copy.
      cache: "no-store",
      headers: { "User-Agent": opts.userAgent, Accept: "image/*" },
      signal: AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
  } catch (err) {
    return done({ outcome: "fetch_error", error: String(err) });
  }

  try {
    if (res.status !== 200) {
      await res.body?.cancel();
      return done({ outcome: "http_error", status: res.status });
    }
    const contentType = res.headers.get("Content-Type") ?? "";
    if (!contentType.toLowerCase().startsWith("image/")) {
      await res.body?.cancel();
      return done({ outcome: "not_image", status: res.status, error: contentType || "no content-type" });
    }

    const lastModified = res.headers.get("Last-Modified");
    const { at, source } = captureTime(lastModified, fetchedAt);
    const key = buildKey(camera.slug, at);

    if (await opts.bucket.head(key)) {
      await res.body?.cancel();
      return done({ outcome: "duplicate", key });
    }

    const body = await res.arrayBuffer();
    const etag = res.headers.get("ETag");
    const meta: Record<string, string> = {
      camera_id: String(camera.cameraId),
      slug: camera.slug,
      source_url: camera.url,
      last_modified: lastModified ?? "",
      fetched_at: fetchedAt.toISOString(),
      bytes: String(body.byteLength),
      ts_source: source,
    };
    if (etag) meta.etag = etag;

    await opts.bucket.put(key, body, {
      httpMetadata: { contentType },
      customMetadata: meta,
    });
    return done({ outcome: "saved", key, bytes: body.byteLength });
  } catch (err) {
    // Body read or R2 failure after a good response.
    return done({ outcome: "fetch_error", error: String(err) });
  }
}

/** One collection pass over all cameras, in parallel. Logs one line per camera. */
export async function collectAll(opts: CollectOptions): Promise<CameraResult[]> {
  const settled = await Promise.allSettled(opts.cameras.map((c) => collectCamera(c, opts)));
  const results = settled.map((s, i): CameraResult =>
    s.status === "fulfilled" ? s.value : { slug: opts.cameras[i].slug, outcome: "fetch_error", ms: 0, error: String(s.reason) },
  );
  for (const r of results) {
    console.log(JSON.stringify({ slug: r.slug, outcome: r.outcome, bytes: r.bytes ?? 0, ms: r.ms, ...(r.status ? { status: r.status } : {}), ...(r.error ? { error: r.error } : {}) }));
  }
  return results;
}
