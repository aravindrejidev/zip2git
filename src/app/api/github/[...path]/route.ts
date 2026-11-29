import { NextRequest } from "next/server";
import { json } from "@/lib/server/guard";
import { detachSession, readSession } from "@/lib/server/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Read-only, allow-listed GitHub proxy used for BROWSING (repo list, branches).
 * The token is attached here from the encrypted cookie.
 *
 * Writes (blobs, trees, commits, refs) no longer go through here: the push engine talks
 * directly to api.github.com so large files are not subject to serverless body limits.
 */
const SEG = "[A-Za-z0-9._-]+";
const RULES: { re: RegExp; query: string[] }[] = [
  { re: /^user$/, query: [] },
  { re: /^user\/repos$/, query: ["per_page", "page", "sort", "affiliation"] },
  { re: new RegExp(`^repos/${SEG}/${SEG}$`), query: [] },
  { re: new RegExp(`^repos/${SEG}/${SEG}/branches$`), query: ["per_page", "page"] },
];

const PASS_HEADERS = ["retry-after", "x-ratelimit-remaining", "x-ratelimit-reset"];

export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const session = await readSession();
  if (!session) return json({ error: "unauthenticated", message: "Please sign in again." }, 401);

  const { path: segments } = await ctx.params;
  const path = segments.join("/");
  if (segments.some((s) => s === "." || s === ".." || s.length > 255) || path.length > 600) {
    return json({ error: "bad_path", message: "Invalid path." }, 400);
  }

  const rule = RULES.find((r) => r.re.test(path));
  if (!rule) return json({ error: "not_allowed", message: "Endpoint not allowed." }, 403);

  const target = new URL(`https://api.github.com/${segments.map(encodeURIComponent).join("/")}`);
  for (const k of rule.query) {
    const v = req.nextUrl.searchParams.get(k);
    if (v && /^[A-Za-z0-9_,.-]{1,64}$/.test(v)) target.searchParams.set(k, v);
  }

  const upstream = await fetch(target, {
    headers: {
      Authorization: `Bearer ${session.token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    cache: "no-store",
  }).catch(() => null);

  if (!upstream) return json({ error: "network", message: "Could not reach GitHub." }, 502);

  if (upstream.status === 401) {
    // token revoked/expired at GitHub: drop our copy too
    return detachSession(json({ error: "unauthenticated", message: "GitHub rejected the saved token. Sign in again." }, 401));
  }

  const headers = new Headers({ "Cache-Control": "no-store", "Content-Type": "application/json" });
  for (const h of PASS_HEADERS) {
    const v = upstream.headers.get(h);
    if (v) headers.set(h, v);
  }
  return new Response(await upstream.text(), { status: upstream.status, headers });
}
