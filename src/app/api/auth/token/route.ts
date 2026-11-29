import { NextRequest } from "next/server";
import { assertSameOrigin, json } from "@/lib/server/guard";
import { readSession } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/**
 * Hands the token to the page so a push can talk to api.github.com directly
 * (file payloads must not pass through a serverless function).
 *
 * The client keeps it in memory only for the duration of one push.
 * Guarded three ways: same-origin POST, custom header, and Sec-Fetch-Site.
 */
export async function POST(req: NextRequest) {
  const blocked = assertSameOrigin(req);
  if (blocked) return blocked;

  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return json({ error: "forbidden", message: "Cross-site request blocked." }, 403);

  const session = await readSession();
  if (!session) return json({ error: "unauthenticated", message: "Please sign in again." }, 401);

  return json({ token: session.token });
}
