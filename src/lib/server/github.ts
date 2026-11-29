import "server-only";

const API = "https://api.github.com";

export interface GhUser {
  login: string;
  avatar_url: string;
}

/** Validates a token against GitHub and returns the account it belongs to. */
export async function fetchGithubUser(token: string): Promise<GhUser | null> {
  const res = await fetch(`${API}/user`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    cache: "no-store",
  }).catch(() => null);
  if (!res || !res.ok) return null;
  const u = (await res.json()) as GhUser;
  return typeof u.login === "string" ? u : null;
}
