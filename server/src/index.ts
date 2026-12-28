import { count, fingerprint, isOn, normalizeCode } from "./codes";
import type { Env } from "./env";

/**
 * Forge's server. It holds the Gemini key, checks an invite code, and passes
 * one request on. What people say is streamed straight through: never read,
 * never stored, never logged.
 */

const GEMINI = "https://generativelanguage.googleapis.com/v1beta/models";
const MAX_BYTES = 25 * 1024 * 1024;
/** Bigger than any typed message: a photo, voice note or video. */
const LARGE_BYTES = 200 * 1024;

type Problem = "bad_code" | "daily_limit" | "too_big" | "unavailable" | "not_found";
const refuse = (status: number, error: Problem) => Response.json({ error }, { status });

/** Gemini refusing our key or our bill. The person did nothing wrong. */
async function refusedUs(response: Response): Promise<boolean> {
  if ([401, 402, 403].includes(response.status)) return true;
  return response.status === 400 && (await response.clone().text()).includes("API_KEY_INVALID");
}

async function route(request: Request, env: Env, send: typeof fetch): Promise<Response> {
  const { pathname } = new URL(request.url);
  const asking = request.method === "POST" ? { "/v1/ask/fast": env.FAST_MODEL, "/v1/ask/main": env.MAIN_MODEL }[pathname] : undefined;
  const checking = request.method === "GET" && pathname === "/v1/code";
  if (!asking && !checking) return refuse(404, "not_found");

  const code = normalizeCode(request.headers.get("x-forge-code") ?? "");
  const hash = code && (await fingerprint(code));
  if (!hash || !(await isOn(env.DB, hash))) return refuse(401, "bad_code");
  if (!asking) return Response.json({ ok: true });

  const stated = request.headers.get("content-length") ?? "";
  if (!/^\d+$/.test(stated)) return refuse(411, "too_big");
  const size = Number(stated);
  if (size > MAX_BYTES) return refuse(413, "too_big");

  const day = new Date().toISOString().slice(0, 10);
  if (!(await count(env.DB, hash, day, size > LARGE_BYTES))) return refuse(429, "daily_limit");

  const response = await send(`${GEMINI}/${asking}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
    body: request.body,
  });
  if (await refusedUs(response)) return refuse(503, "unavailable");
  return new Response(response.body, { status: response.status, headers: { "content-type": response.headers.get("content-type") ?? "application/json" } });
}

export async function handle(request: Request, env: Env, send: typeof fetch = fetch): Promise<Response> {
  try {
    return await route(request, env, send);
  } catch {
    return refuse(503, "unavailable");
  }
}

export default { fetch: (request, env) => handle(request, env) } satisfies ExportedHandler<Env>;
