import { NextRequest, NextResponse } from "next/server";
import { open, safeEqual } from "@/lib/server/crypto";
import { appUrl } from "@/lib/server/guard";
import { fetchGithubUser } from "@/lib/server/github";
import { OAUTH_COOKIE, attachSession, cookieBase } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** Only these fixed codes are ever put in the redirect URL - nothing is reflected. */
function fail(code: "denied" | "state" | "exchange" | "user") {
  const res = NextResponse.redirect(`${appUrl()}/?auth_error=${code}`);
  res.cookies.set(OAUTH_COOKIE, "", { ...cookieBase, path: "/api/auth/github", maxAge: 0 });
  return res;
}

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  if (p.get("error")) return fail("denied");

  const code = p.get("code");
  const state = p.get("state");
  const stored = req.cookies.get(OAUTH_COOKIE)?.value;
  const parsed = stored ? open(stored) : null;
  if (!code || !state || !parsed) return fail("state");

  let saved: { state: string; verifier: string };
  try {
    saved = JSON.parse(parsed);
  } catch {
    return fail("state");
  }
  if (!safeEqual(saved.state, state)) return fail("state");

  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: process.env.GITHUB_CLIENT_ID,
      client_secret: process.env.GITHUB_CLIENT_SECRET,
      code,
      redirect_uri: `${appUrl()}/api/auth/github/callback`,
      code_verifier: saved.verifier,
    }),
    cache: "no-store",
  });
  const data = (await tokenRes.json().catch(() => ({}))) as { access_token?: string };
  if (!tokenRes.ok || !data.access_token) return fail("exchange");

  const user = await fetchGithubUser(data.access_token);
  if (!user) return fail("user");

  const res = NextResponse.redirect(`${appUrl()}/`);
  attachSession(res, { token: data.access_token, method: "oauth", login: user.login, avatarUrl: user.avatar_url });
  res.cookies.set(OAUTH_COOKIE, "", { ...cookieBase, path: "/api/auth/github", maxAge: 0 }); // single use
  return res;
}
