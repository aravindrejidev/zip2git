"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { friendlyError, ghPaged, isAbort } from "@/lib/github-client";
import type { RepoLite } from "@/lib/types";

interface RawRepo {
  full_name: string;
  name: string;
  private: boolean;
  archived: boolean;
  default_branch: string;
  owner: { login: string };
  permissions?: { push?: boolean };
}

/** Loads every repo the token can push to, page by page, so the list is usable before it is complete. */
export function useRepos(enabled: boolean) {
  const [repos, setRepos] = useState<RepoLite[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ctl = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    ctl.current?.abort();
    const c = new AbortController();
    ctl.current = c;
    setRepos([]);
    setError(null);
    setLoading(true);
    try {
      await ghPaged<RawRepo>("user/repos?sort=pushed&affiliation=owner,collaborator,organization_member", {
        maxPages: 10,
        signal: c.signal,
        onPage: (items) =>
          setRepos((prev) => [
            ...prev,
            ...items
              .filter((r) => !r.archived && r.permissions?.push !== false)
              .map((r) => ({ fullName: r.full_name, owner: r.owner.login, name: r.name, isPrivate: r.private, defaultBranch: r.default_branch })),
          ]),
      });
    } catch (e) {
      if (!isAbort(e)) setError(friendlyError(e));
    } finally {
      if (ctl.current === c) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (enabled) void load();
    else { ctl.current?.abort(); setRepos([]); }
    return () => ctl.current?.abort();
  }, [enabled, load]);

  return { repos, loading, error, reload: load };
}
