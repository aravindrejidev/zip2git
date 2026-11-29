import "server-only";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { open, seal } from "./crypto";

/**
 * The GitHub token lives ONLY inside this encrypted, httpOnly cookie.
 * Client-side JavaScript can never read it - not localStorage, not memory,
 * not document.cookie - so XSS cannot exfiltrate it.
 */
export interface Session {
  token: string;
  method: "oauth" | "pat";
  login: string;
  avatarUrl: string;
  exp: number; // epoch ms
}

const PROD = process.env.NODE_ENV === "production";
// "__Host-" pins the cookie to this exact origin (Secure, Path=/, no Domain).
export const SESSION_COOKIE = PROD ? "__Host-z2g" : "z2g";
const TTL_HOURS = Math.min(Math.max(Number(process.env.SESSION_TTL_HOURS) || 12, 1), 168);

export const OAUTH_COOKIE = "z2g_oauth";

export const cookieBase = {
  httpOnly: true,
  secure: PROD,
  sameSite: "lax" as const, // "lax": the OAuth redirect back from github.com is a cross-site GET
  path: "/",
};

export async function readSession(): Promise<Session | null> {
  const raw = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!raw) return null;
  const json = open(raw);
  if (!json) return null;
  try {
    const s = JSON.parse(json) as Session;
    if (!s.token || typeof s.exp !== "number" || s.exp < Date.now()) return null;
    return s;
  } catch {
    return null;
  }
}

/** Sets the encrypted session cookie directly on the outgoing response. */
export function attachSession(res: NextResponse, data: Omit<Session, "exp">): NextResponse {
  const exp = Date.now() + TTL_HOURS * 3600_000;
  res.cookies.set(SESSION_COOKIE, seal(JSON.stringify({ ...data, exp })), { ...cookieBase, maxAge: TTL_HOURS * 3600 });
  return res;
}

export function detachSession(res: NextResponse): NextResponse {
  res.cookies.set(SESSION_COOKIE, "", { ...cookieBase, maxAge: 0 });
  return res;
}
