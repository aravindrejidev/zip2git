import { NextRequest } from "next/server";
import { assertSameOrigin, configProblem, json, oauthConfigured } from "@/lib/server/guard";
import { detachSession, readSession } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** Who am I? Never returns the token. */
export async function GET() {
  const s = await readSession();
  const problem = configProblem();
  return json({
    configProblem: problem,
    authenticated: !!s,
    login: s?.login ?? null,
    avatarUrl: s?.avatarUrl ?? null,
    method: s?.method ?? null,
    expiresAt: s?.exp ?? null,
    oauthEnabled: oauthConfigured() && !problem,
  });
}

/** Logout. For OAuth sessions the token is also revoked at GitHub. */
export async function DELETE(req: NextRequest) {
  const blocked = assertSameOrigin(req);
  if (blocked) return blocked;

  const s = await readSession();
  if (s?.method === "oauth" && oauthConfigured()) {
    const basic = Buffer.from(`${process.env.GITHUB_CLIENT_ID}:${process.env.GITHUB_CLIENT_SECRET}`).toString("base64");
    await fetch(`https://api.github.com/applications/${process.env.GITHUB_CLIENT_ID}/token`, {
      method: "DELETE",
      headers: { Authorization: `Basic ${basic}`, Accept: "application/vnd.github+json", "Content-Type": "application/json" },
      body: JSON.stringify({ access_token: s.token }),
    }).catch(() => undefined); // logout must succeed even if GitHub is unreachable
  }
  return detachSession(json({ ok: true }));
}
