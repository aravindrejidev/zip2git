import "server-only";
import { NextRequest, NextResponse } from "next/server";

/**
 * CSRF defence for every state-changing route:
 *  1. Origin header must match the host we are served from
 *  2. a custom header that cross-site forms cannot set
 */
export function assertSameOrigin(req: NextRequest): NextResponse | null {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return null;

  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  let ok = false;
  try {
    ok = !!origin && !!host && new URL(origin).host === host;
  } catch {
    ok = false;
  }
  if (!ok || req.headers.get("x-requested-with") !== "z2g") {
    return json({ error: "forbidden", message: "Cross-origin request blocked." }, 403);
  }
  return null;
}

export function json(body: unknown, status = 200, headers?: Record<string, string>) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
}

export function appUrl(): string {
  const u = process.env.APP_URL;
  if (!u) throw new Error("APP_URL is not set.");
  return u.replace(/\/+$/, "");
}

export const oauthConfigured = () =>
  !!process.env.GITHUB_CLIENT_ID && !!process.env.GITHUB_CLIENT_SECRET;
