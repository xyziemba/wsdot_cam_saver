import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker, { userAgent, type Env } from "../src/index";
import { CAMERAS } from "../src/cameras";

async function call(path: string, headers: Record<string, string> = {}) {
  const ctx = createExecutionContext();
  const res = await worker.fetch(new Request(`https://w.example${path}`, { headers }), env, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

afterEach(() => vi.unstubAllGlobals());

describe("fetch handler", () => {
  it("returns 404 for other paths", async () => {
    expect((await call("/")).status).toBe(404);
    expect((await call("/anything")).status).toBe(404);
  });

  it("returns 404 for /run with no token", async () => {
    expect((await call("/run")).status).toBe(404);
    expect((await call("/run", { Authorization: "Basic abc" })).status).toBe(404);
  });

  it("returns 403 for /run with a wrong bearer token", async () => {
    expect((await call("/run", { Authorization: "Bearer wrong" })).status).toBe(403);
  });

  it("runs one pass and returns per-camera JSON with the right token", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("err", { status: 503, headers: { "Content-Type": "text/plain" } })));
    const res = await call("/run", { Authorization: "Bearer test-token" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { results: { slug: string; outcome: string }[] };
    expect(body.results).toHaveLength(CAMERAS.length);
    expect(body.results.every((r) => r.outcome === "http_error")).toBe(true);
  });
});

describe("userAgent", () => {
  it("adds CONTACT only when it is set", () => {
    const base = { BUCKET: env.BUCKET } as Env;
    expect(userAgent(base)).not.toContain("contact:");
    expect(userAgent({ ...base, CONTACT: "ops@example.com" })).toMatch(/ contact: ops@example\.com$/);
  });
});
