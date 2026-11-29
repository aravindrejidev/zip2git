/**
 * Browser-side GitHub client with two routes:
 *  - default: OUR /api/github proxy (token attached server-side from the encrypted cookie).
 *    Used for browsing (repo list, branches).
 *  - `token` given: straight to api.github.com from the browser. Used by the push engine so file
 *    payloads never touch a serverless function (no 4.5 MB cap).
 */
export class GhError extends Error {
  constructor(message: string, public status: number, public code?: string, public endpoint?: string) {
    super(message);
    this.name = "GhError";
  }
}

export const UNAUTHORIZED_EVENT = "z2g:unauthorized";

export const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException("Aborted", "AbortError"));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => { clearTimeout(t); reject(new DOMException("Aborted", "AbortError")); }, { once: true });
  });
}

export interface Opts {
  method?: "GET" | "POST" | "PATCH" | "PUT";
  body?: unknown;
  /** Pre-serialised JSON body (e.g. a Blob), for large payloads. */
  rawBody?: BodyInit;
  /** In-memory GitHub token. Presence switches the call to direct-to-GitHub mode. */
  token?: string;
  retries?: number;
  signal?: AbortSignal;
  onRetry?: (seconds: number) => void;
}

export async function gh<T = unknown>(path: string, opts: Opts = {}): Promise<T> {
  const { method = "GET", body, rawBody, token, retries = 0, signal, onRetry } = opts;
  const hasBody = rawBody !== undefined || body !== undefined;
  const [pathname, query] = path.split("?");
  // "POST /git/trees": which GitHub call failed, without the owner/repo noise
  const endpoint = `${method} /${pathname.replace(/^repos\/[^/]+\/[^/]+\/?/, "")}`;
  const encoded = pathname.split("/").map(encodeURIComponent).join("/") + (query ? `?${query}` : "");
  const url = token ? `https://api.github.com/${encoded}` : `/api/github/${encoded}`;

  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, {
        method,
        cache: "no-store",
        signal,
        referrerPolicy: "no-referrer",
        // Direct mode must not send our site's cookies to GitHub.
        credentials: token ? "omit" : "same-origin",
        headers: token
          ? { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", ...(hasBody ? { "Content-Type": "application/json" } : {}) }
          : { "X-Requested-With": "z2g", ...(hasBody ? { "Content-Type": "application/json" } : {}) },
        body: rawBody ?? (body !== undefined ? JSON.stringify(body) : undefined),
      });
    } catch (e) {
      if (isAbort(e)) throw e;
      if (attempt < retries) { await sleep(800 * 2 ** attempt, signal); continue; }
      throw new GhError("Network error. Check your connection and try again.", 0, "network", endpoint);
    }

    const text = await res.text();
    let json: { message?: string; error?: string; errors?: unknown[] } | null = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON body */ }

    if (res.ok) return json as T;

    if (res.status === 401) {
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
      throw new GhError(json?.message ?? "Session expired. Sign in again.", 401, "unauthenticated", endpoint);
    }

    const msg = json?.message ?? `GitHub returned ${res.status}`;
    const limited = res.status === 429 || (res.status === 403 && /rate limit|abuse|secondary/i.test(msg));
    if (attempt < retries && (limited || res.status >= 500)) {
      const ra = parseInt(res.headers.get("retry-after") ?? "", 10);
      const wait = ra > 0 ? Math.min(ra, 60) : Math.min(2 ** attempt, 30);
      onRetry?.(wait);
      await sleep(wait * 1000, signal);
      continue;
    }

    const detail = (json?.errors ?? [])
      .map((d) => (typeof d === "string" ? d : (d as { message?: string })?.message ?? ""))
      .filter(Boolean)
      .join("; ");
    throw new GhError(detail ? `${msg} (${detail})` : msg, res.status, json?.error, endpoint);
  }
}

export async function ghPaged<T>(
  path: string,
  { maxPages = 10, perPage = 100, signal, onPage }: { maxPages?: number; perPage?: number; signal?: AbortSignal; onPage?: (items: T[]) => void } = {},
): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const sep = path.includes("?") ? "&" : "?";
    const items = await gh<T[]>(`${path}${sep}per_page=${perPage}&page=${page}`, { signal, retries: 2 });
    all.push(...items);
    onPage?.(items);
    if (items.length < perPage) break;
  }
  return all;
}

export function friendlyError(e: unknown): string {
  if (e instanceof GhError) {
    if (e.code === "workflow_scope") return e.message; // already fully explained
    const where = e.endpoint ? ` [${e.endpoint}]` : "";
    switch (e.status) {
      case 0: return e.message;
      case 401: return e.message;
      case 403: return `${e.message}${where}. Check the token's permissions, or wait a minute if GitHub is rate-limiting you.`;
      case 404: return `GitHub answered “${e.message}”${where}. The token may lack permission for this change, or the repository or branch is gone.`;
      case 413: return "GitHub rejected a file because it is too large (the limit is 100 MB per file).";
      case 422:
        if (/fast.?forward/i.test(e.message)) return "The branch changed on GitHub while you were uploading. Nothing was overwritten. Run the push again.";
        return `GitHub could not process this change: ${e.message}${where}`;
      default: return `${e.message}${where}`;
    }
  }
  return e instanceof Error ? e.message : "Something went wrong.";
}
