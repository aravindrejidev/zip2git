import { NextResponse } from "next/server";
import { randomToken, seal, sha256Base64Url } from "@/lib/server/crypto";
import { appUrl, configProblem, oauthConfigured } from "@/lib/server/guard";
import { OAUTH_COOKIE, cookieBase } from "@/lib/server/session";

export const dynamic = "force-dynamic";

export async function GET() {
  if (configProblem() || !oauthConfigured()) {
    // relative Location: works even when APP_URL itself is the thing that is missing
    return new NextResponse(null, { status: 302, headers: { Location: "/?auth_error=oauth_disabled" } });
  }

  const state = randomToken(24);
  const verifier = randomToken(48); // PKCE: the code is useless without this
  const challenge = sha256Base64Url(verifier);

  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", process.env.GITHUB_CLIENT_ID!);
  url.searchParams.set("redirect_uri", `${appUrl()}/api/auth/github/callback`);
  url.searchParams.set("scope", "repo"); // needed to push to private repos
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("allow_signup", "false");

  const res = NextResponse.redirect(url.toString());
  res.cookies.set(OAUTH_COOKIE, seal(JSON.stringify({ state, verifier })), {
    ...cookieBase,
    path: "/api/auth/github",
    maxAge: 600,
  });
  return res;
}
