"use client";

import { useMemo, useState } from "react";
import { ChevronIcon, LockIcon, RefreshIcon } from "./icons";
import { Sheet, inputCls } from "./ui";
import type { RepoLite } from "@/lib/types";

interface Props {
  repos: RepoLite[];
  loading: boolean;
  error: string | null;
  value: RepoLite | null;
  disabled?: boolean;
  onChange: (r: RepoLite) => void;
  onReload: () => void;
}

const MAX_ROWS = 60; // keeps the DOM tiny even for accounts with hundreds of repos

export function RepoPicker({ repos, loading, error, value, disabled, onChange, onReload }: Props) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");

  const results = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = needle ? repos.filter((r) => r.fullName.toLowerCase().includes(needle)) : repos;
    return { rows: list.slice(0, MAX_ROWS), total: list.length };
  }, [repos, q]);

  const close = () => { setOpen(false); setQ(""); };

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className={`${inputCls} flex items-center justify-between gap-2 text-left disabled:opacity-50`}
        aria-haspopup="dialog"
      >
        <span className="flex min-w-0 items-center gap-2">
          {value?.isPrivate && <LockIcon className="h-3.5 w-3.5 shrink-0 text-stone-500" />}
          <span className={`truncate ${value ? "text-stone-100" : "text-stone-600"}`}>
            {value ? value.fullName : loading && !repos.length ? "Loading repositories…" : "Choose a repository"}
          </span>
        </span>
        <ChevronIcon className="h-4 w-4 shrink-0 text-stone-500" />
      </button>

      <Sheet open={open} onClose={close} title="Choose a repository">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-stone-100">Repositories</h2>
            <button onClick={onReload} aria-label="Reload repositories" className="flex h-11 w-11 items-center justify-center rounded-xl text-stone-400 active:bg-white/5">
              <RefreshIcon className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>

          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by owner or name"
            type="search"
            inputMode="search"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className={inputCls}
            aria-label="Search repositories"
          />

          {error && <p role="alert" className="rounded-xl border border-crimson/40 bg-crimson/10 p-3 text-xs text-red-300">{error}</p>}

          <ul className="max-h-[50dvh] space-y-1 overflow-y-auto overscroll-contain">
            {results.rows.map((r) => (
              <li key={r.fullName}>
                <button
                  onClick={() => { onChange(r); close(); }}
                  className={`flex min-h-12 w-full items-center gap-2 rounded-xl px-3 text-left text-sm active:bg-white/10 ${value?.fullName === r.fullName ? "bg-crimson/15 text-stone-100" : "text-stone-300"}`}
                >
                  {r.isPrivate ? <LockIcon className="h-3.5 w-3.5 shrink-0 text-stone-500" /> : <span className="h-3.5 w-3.5 shrink-0" />}
                  <span className="min-w-0 flex-1 truncate">{r.fullName}</span>
                </button>
              </li>
            ))}
            {!results.rows.length && !loading && <li className="px-3 py-6 text-center text-xs text-stone-500">{repos.length ? "No repository matches your search." : "No repositories found for this account."}</li>}
          </ul>

          <p className="text-center text-xs text-stone-600" aria-live="polite">
            {loading ? `Loading… ${repos.length} so far` : results.total > MAX_ROWS ? `Showing ${MAX_ROWS} of ${results.total}. Keep typing to narrow down.` : `${results.total} repositories`}
          </p>
        </div>
      </Sheet>
    </>
  );
}
