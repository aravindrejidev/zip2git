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

/**
 * Human-readable reason the server cannot sign anyone in, or null when it is set up correctly.
 * Only SESSION_SECRET is required for token (PAT) sign-in; APP_URL is additionally needed for GitHub login.
 */
export function configProblem(): string | null {
  const secret = process.env.SESSION_SECRET;
  return !secret || secret.length < 32
    ? "Server setup incomplete: set SESSION_SECRET (32+ random characters) in your hosting environment variables, then redeploy."
    : null;
}

export const oauthConfigured = () =>
  !!process.env.GITHUB_CLIENT_ID && !!process.env.GITHUB_CLIENT_SECRET && !!process.env.APP_URL && !configProblem();
