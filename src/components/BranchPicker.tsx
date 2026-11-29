"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronIcon } from "./icons";
import { Sheet, inputCls } from "./ui";
import { ghPaged, isAbort } from "@/lib/github-client";
import { validateBranch } from "@/lib/paths";
import type { RepoLite } from "@/lib/types";

interface Props {
  repo: RepoLite | null;
  value: string;
  disabled?: boolean;
  onChange: (branch: string) => void;
}

export function BranchPicker({ repo, value, disabled, onChange }: Props) {
  const [branches, setBranches] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");

  useEffect(() => {
    if (!repo) { setBranches([]); return; }
    const c = new AbortController();
    setLoading(true);
    ghPaged<{ name: string }>(`repos/${repo.owner}/${repo.name}/branches`, { maxPages: 3, signal: c.signal })
      .then((list) => setBranches(list.map((b) => b.name)))
      .catch((e) => { if (!isAbort(e)) setBranches([]); }) // empty repo → the default branch is still offered below
      .finally(() => { if (!c.signal.aborted) setLoading(false); });
    return () => c.abort();
  }, [repo]);

  const options = useMemo(() => {
    const set = new Set(branches);
    if (repo) set.add(repo.defaultBranch);
    const needle = q.trim().toLowerCase();
    return [...set].filter((b) => !needle || b.toLowerCase().includes(needle)).slice(0, 60);
  }, [branches, repo, q]);

  const typed = validateBranch(q);
  const canCreate = !!typed && !branches.includes(typed) && typed !== repo?.defaultBranch;
  const close = () => { setOpen(false); setQ(""); };
  const pick = (b: string) => { onChange(b); close(); };

  return (
    <>
      <button
        type="button"
        disabled={disabled || !repo}
        onClick={() => setOpen(true)}
        className={`${inputCls} flex items-center justify-between gap-2 text-left disabled:opacity-50`}
        aria-haspopup="dialog"
      >
        <span className={`truncate ${value ? "text-stone-100" : "text-stone-600"}`}>{value || "Choose a branch"}</span>
        <ChevronIcon className="h-4 w-4 shrink-0 text-stone-500" />
      </button>

      <Sheet open={open} onClose={close} title="Choose a branch">
        <div className="space-y-3">
          <h2 className="text-lg font-semibold text-stone-100">Branch</h2>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search, or type a new branch name"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            className={inputCls}
            aria-label="Search or create a branch"
          />
          <ul className="max-h-[50dvh] space-y-1 overflow-y-auto overscroll-contain">
            {canCreate && (
              <li>
                <button onClick={() => pick(typed!)} className="flex min-h-12 w-full items-center rounded-xl border border-dashed border-crimson/60 px-3 text-left text-sm text-red-300 active:bg-crimson/10">
                  <span className="truncate">Create “{typed}” from {repo?.defaultBranch}</span>
                </button>
              </li>
            )}
            {options.map((b) => (
              <li key={b}>
                <button onClick={() => pick(b)} className={`flex min-h-12 w-full items-center gap-2 rounded-xl px-3 text-left text-sm active:bg-white/10 ${b === value ? "bg-crimson/15 text-stone-100" : "text-stone-300"}`}>
                  <span className="min-w-0 flex-1 truncate">{b}</span>
                  {b === repo?.defaultBranch && <span className="shrink-0 text-xs text-stone-600">default</span>}
                </button>
              </li>
            ))}
            {loading && <li className="px-3 py-4 text-center text-xs text-stone-500">Loading branches…</li>}
          </ul>
        </div>
      </Sheet>
    </>
  );
}
