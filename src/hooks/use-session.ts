"use client";

import { useCallback, useEffect, useState } from "react";
import { GhError, UNAUTHORIZED_EVENT } from "@/lib/github-client";
import type { SessionInfo } from "@/lib/types";

const LOGGED_OUT = (oauthEnabled: boolean): SessionInfo => ({ authenticated: false, login: null, avatarUrl: null, method: null, oauthEnabled });

export function useSession() {
  const [session, setSession] = useState<SessionInfo | null>(null); // null = still checking

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/session", { cache: "no-store", credentials: "same-origin" });
      setSession((await res.json()) as SessionInfo);
    } catch {
      setSession(LOGGED_OUT(false));
    }
  }, []);

  useEffect(() => {
    void refresh();
    const onUnauthorized = () => setSession((s) => LOGGED_OUT(s?.oauthEnabled ?? false));
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, [refresh]);

  /** The token travels once, over HTTPS, to our own origin. It is never kept in React state or storage. */
  const loginWithToken = useCallback(async (token: string): Promise<string | null> => {
    try {
      const res = await fetch("/api/auth/pat", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-Requested-With": "z2g" },
        body: JSON.stringify({ token }),
      });
      // Read as text first: a crashed server function returns HTML/empty, which must not look like "offline".
      const text = await res.text();
      let data: { message?: string } = {};
      try { data = JSON.parse(text) as { message?: string }; } catch { /* not JSON */ }
      if (!res.ok) {
        return data.message ?? `The server failed (HTTP ${res.status}). If you just deployed, check that the SESSION_SECRET environment variable is set.`;
      }
      await refresh();
      return null;
    } catch {
      return "Could not reach the server. Check your connection and try again.";
    }
  }, [refresh]);

  /**
   * Fetches the token into memory for ONE push. The caller must drop it afterwards.
   * It is deliberately not kept in React state, so it never re-renders or lingers in devtools state.
   */
  const fetchToken = useCallback(async (): Promise<string> => {
    let res: Response;
    try {
      res = await fetch("/api/auth/token", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "X-Requested-With": "z2g" },
      });
    } catch {
      throw new GhError("Network error. Check your connection and try again.", 0, "network");
    }
    if (!res.ok) {
      if (res.status === 401) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
      throw new GhError("Session expired. Sign in again.", res.status, "unauthenticated");
    }
    return ((await res.json()) as { token: string }).token;
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch("/api/auth/session", { method: "DELETE", credentials: "same-origin", headers: { "X-Requested-With": "z2g" } });
    } finally {
      await refresh();
    }
  }, [refresh]);

  return { session, loginWithToken, logout, refresh, fetchToken };
}
