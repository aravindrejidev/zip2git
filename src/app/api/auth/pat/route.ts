import { NextRequest } from "next/server";
import { assertSameOrigin, configProblem, json } from "@/lib/server/guard";
import { fetchGithubUser } from "@/lib/server/github";
import { attachSession } from "@/lib/server/session";

export const dynamic = "force-dynamic";

// ghp_… / github_pat_… / gho_… / legacy 40-hex. Anything else never leaves this route.
const TOKEN_RE = /^[A-Za-z0-9_]{20,255}$/;

export async function POST(req: NextRequest) {
  const blocked = assertSameOrigin(req);
  if (blocked) return blocked;

  const problem = configProblem();
  if (problem) return json({ error: "misconfigured", message: problem }, 500);

  let token = "";
  try {
    const body = (await req.json()) as { token?: unknown };
    token = typeof body.token === "string" ? body.token.trim() : "";
  } catch {
    return json({ error: "bad_request", message: "Invalid request body." }, 400);
  }
  if (!TOKEN_RE.test(token)) {
    return json({ error: "bad_token", message: "That does not look like a GitHub token." }, 400);
  }

  const user = await fetchGithubUser(token);
  if (!user) {
    return json({ error: "rejected", message: "GitHub rejected this token. Check it has not expired." }, 401);
  }

  // The token is never echoed back.
  const res = json({ ok: true, login: user.login, avatarUrl: user.avatar_url, method: "pat" });
  return attachSession(res, { token, method: "pat", login: user.login, avatarUrl: user.avatar_url });
}
