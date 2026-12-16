import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Camera } from "../src/cameras";
import { collectAll, collectCamera } from "../src/collector";
import { buildKey, captureTime } from "../src/keys";

const cam: Camera = { slug: "mercer", title: "Mercer St", cameraId: 1030, milepost: 167.0, url: "https://images.example/mercer.jpg" };
const LM = "Fri, 11 Dec 2026 01:11:26 GMT";
const FETCHED = new Date("2026-12-11T01:12:00.500Z");

function jpeg(headers: Record<string, string> = {}, status = 200, body = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9])) {
  return new Response(body, { status, headers: { "Content-Type": "image/jpeg", ...headers } });
}
function opts(fetchFn: typeof fetch) {
  return { bucket: env.BUCKET, cameras: [cam], userAgent: "test-agent", fetchFn, now: () => FETCHED };
}

beforeEach(async () => {
  const listed = await env.BUCKET.list();
  await Promise.all(listed.objects.map((o) => env.BUCKET.delete(o.key)));
});

describe("buildKey", () => {
  it("uses UTC date folders and a compact timestamp", () => {
    expect(buildKey("mercer", new Date("2026-12-10T19:32:15Z"))).toBe("mercer/2026/12/10/mercer_20261210T193215Z.jpg");
  });
  it("zero-pads and does not shift across a Pacific-time day boundary", () => {
    // 2027-01-02 05:04:03 UTC is still Jan 1 in Seattle; folder must be the UTC day.
    expect(buildKey("denny", new Date("2027-01-02T05:04:03Z"))).toBe("denny/2027/01/02/denny_20270102T050403Z.jpg");
  });
});

describe("captureTime", () => {
  it("uses Last-Modified when present", () => {
    expect(captureTime(LM, FETCHED)).toEqual({ at: new Date("2026-12-11T01:11:26Z"), source: "last_modified" });
  });
  it("falls back to fetch time when missing or invalid", () => {
    expect(captureTime(null, FETCHED)).toEqual({ at: FETCHED, source: "fetch" });
    expect(captureTime("not a date", FETCHED)).toEqual({ at: FETCHED, source: "fetch" });
  });
});

describe("collectCamera", () => {
  it("saves a new image with metadata", async () => {
    const fetchFn = vi.fn(async () => jpeg({ "Last-Modified": LM, ETag: '"abc"' }));
    const r = await collectCamera(cam, opts(fetchFn as unknown as typeof fetch));
    expect(r).toMatchObject({ outcome: "saved", key: "mercer/2026/12/11/mercer_20261211T011126Z.jpg", bytes: 7 });

    const [, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(new Headers(init.headers).get("User-Agent")).toBe("test-agent");
    expect(init.cache).toBe("no-store");

    const obj = await env.BUCKET.head(r.key!);
    expect(obj?.httpMetadata?.contentType).toBe("image/jpeg");
    expect(obj?.customMetadata).toEqual({
      camera_id: "1030",
      slug: "mercer",
      source_url: cam.url,
      last_modified: LM,
      fetched_at: FETCHED.toISOString(),
      etag: '"abc"',
      bytes: "7",
      ts_source: "last_modified",
    });
  });

  it("skips an image already stored", async () => {
    const fetchFn = (async () => jpeg({ "Last-Modified": LM })) as unknown as typeof fetch;
    expect((await collectCamera(cam, opts(fetchFn))).outcome).toBe("saved");
    const putSpy = vi.spyOn(env.BUCKET, "put");
    const second = await collectCamera(cam, opts(fetchFn));
    expect(second.outcome).toBe("duplicate");
    expect(putSpy).not.toHaveBeenCalled();
    putSpy.mockRestore();
    expect((await env.BUCKET.list()).objects).toHaveLength(1);
  });

  it("uses fetch time and marks ts_source=fetch without Last-Modified", async () => {
    const r = await collectCamera(cam, opts((async () => jpeg()) as unknown as typeof fetch));
    expect(r).toMatchObject({ outcome: "saved", key: "mercer/2026/12/11/mercer_20261211T011200Z.jpg" });
    const obj = await env.BUCKET.head(r.key!);
    expect(obj?.customMetadata?.ts_source).toBe("fetch");
    expect(obj?.customMetadata?.last_modified).toBe("");
    expect(obj?.customMetadata).not.toHaveProperty("etag");
  });

  it("classifies HTTP errors, non-images and network failures", async () => {
    const notFound = await collectCamera(cam, opts((async () => new Response("nope", { status: 404, headers: { "Content-Type": "text/html" } })) as unknown as typeof fetch));
    expect(notFound).toMatchObject({ outcome: "http_error", status: 404 });

    const html = await collectCamera(cam, opts((async () => new Response("<html>", { headers: { "Content-Type": "text/html" } })) as unknown as typeof fetch));
    expect(html.outcome).toBe("not_image");

    const boom = await collectCamera(cam, opts((async () => { throw new Error("timeout"); }) as unknown as typeof fetch));
    expect(boom).toMatchObject({ outcome: "fetch_error" });
    expect((await env.BUCKET.list()).objects).toHaveLength(0);
  });
});

describe("collectAll", () => {
  it("one failing camera does not block the others", async () => {
    const other: Camera = { ...cam, slug: "denny", cameraId: 9365, url: "https://images.example/denny.jpg" };
    const fetchFn = (async (url: string) => {
      if (url.includes("mercer")) throw new Error("down");
      return jpeg({ "Last-Modified": LM });
    }) as unknown as typeof fetch;
    const results = await collectAll({ ...opts(fetchFn), cameras: [cam, other] });
    expect(results.map((r) => [r.slug, r.outcome])).toEqual([["mercer", "fetch_error"], ["denny", "saved"]]);
  });
});
