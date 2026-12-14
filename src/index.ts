import { CAMERAS } from "./cameras";
import { collectAll, type CollectOptions } from "./collector";

export interface Env {
  BUCKET: R2Bucket;
  /** Secret: bearer token for /run. Set with `npx wrangler secret put RUN_TOKEN`. */
  RUN_TOKEN?: string;
  /** Secret, optional: contact (email or URL) appended to the User-Agent so WSDOT can reach the operator. */
  CONTACT?: string;
}

export function userAgent(env: Env): string {
  const base = "wsdot-cam-saver/0.1 (+https://github.com/xyziemba/wsdot_cam_saver)";
  return env.CONTACT ? `${base} contact: ${env.CONTACT}` : base;
}

function options(env: Env): CollectOptions {
  return { bucket: env.BUCKET, cameras: CAMERAS, userAgent: userAgent(env) };
}

async function tokenMatches(given: string, expected: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(given)),
    crypto.subtle.digest("SHA-256", enc.encode(expected)),
  ]);
  return crypto.subtle.timingSafeEqual(a, b);
}

export default {
  async scheduled(_controller, env, _ctx): Promise<void> {
    await collectAll(options(env));
  },

  async fetch(request, env, _ctx): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== "/run") return new Response("Not found", { status: 404 });

    // No token configured, or none sent: behave as if /run does not exist.
    const auth = request.headers.get("Authorization") ?? "";
    const given = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    if (!env.RUN_TOKEN || !given) return new Response("Not found", { status: 404 });
    if (!(await tokenMatches(given, env.RUN_TOKEN))) return new Response("Forbidden", { status: 403 });

    const results = await collectAll(options(env));
    return Response.json({ ranAt: new Date().toISOString(), results });
  },
} satisfies ExportedHandler<Env>;
