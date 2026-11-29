"use client";

import { useMemo, useState } from "react";
import { CheckIcon, ChevronIcon } from "./icons";
import { inputCls } from "./ui";
import {
  allDirPaths, buildTree, checkState, countSelected, flattenRows, folderShouldInclude,
  searchFiles, setIds, sumKnownBytes, workflowFiles, type CheckState,
} from "@/lib/file-tree";
import { formatBytes } from "@/lib/paths";
import type { PlannedFile } from "@/lib/types";

interface Props {
  files: PlannedFile[];
  /** zip names the user has UNselected */
  excluded: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
  subfolder: string;
}

const PAGE = 300; // rows rendered at once: keeps huge archives light on a phone
const SEARCH_MAX = 200;
const AUTO_OPEN_LIMIT = 60; // small archives open fully, big ones start collapsed

function Box({ state }: { state: CheckState }) {
  return (
    <span
      aria-hidden
      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
        state === "off" ? "border-white/25 bg-transparent" : "border-crimson bg-crimson text-white"
      }`}
    >
      {state === "on" && <CheckIcon className="h-3.5 w-3.5" />}
      {state === "mixed" && <span className="h-0.5 w-2.5 rounded bg-white" />}
    </span>
  );
}

export function FileSelector({ files, excluded, onChange, subfolder }: Props) {
  const tree = useMemo(() => buildTree(files), [files]);
  const [open, setOpen] = useState<Set<string>>(() => new Set(files.length <= AUTO_OPEN_LIMIT ? allDirPaths(tree) : []));
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);

  const selected = useMemo(() => files.filter((f) => !excluded.has(f.zipName)), [files, excluded]);
  const size = useMemo(() => sumKnownBytes(selected), [selected]);
  const workflows = useMemo(() => workflowFiles(selected, subfolder), [selected, subfolder]);
  const searching = query.trim().length > 0;
  const found = useMemo(() => searchFiles(files, query, SEARCH_MAX), [files, query]);
  const rows = useMemo(() => (searching ? [] : flattenRows(tree, open, excluded)), [searching, tree, open, excluded]);

  const toggleOpen = (path: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });

  const allIds = useMemo(() => files.map((f) => f.zipName), [files]);
  const foundIds = useMemo(() => found.rows.map((f) => f.zipName), [found]);
  const foundSelected = countSelected(foundIds, excluded);

  return (
    <div className="space-y-3">
      {/* summary */}
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-2xl font-semibold leading-none text-stone-100">
            {selected.length}
            <span className="text-base font-normal text-stone-500"> / {files.length}</span>
          </p>
          <p className="mt-1.5 text-xs text-stone-500">
            selected{size.bytes > 0 ? ` · ${size.unknown ? "≥ " : ""}${formatBytes(size.bytes)}` : ""}
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => onChange(new Set())} disabled={!excluded.size} className="min-h-11 rounded-xl border border-white/10 px-3.5 text-xs font-semibold text-stone-200 active:bg-white/10 disabled:opacity-35">
            All
          </button>
          <button onClick={() => onChange(new Set(allIds))} disabled={selected.length === 0} className="min-h-11 rounded-xl border border-white/10 px-3.5 text-xs font-semibold text-stone-200 active:bg-white/10 disabled:opacity-35">
            None
          </button>
        </div>
      </div>

      {workflows.length > 0 && (
        <div role="note" className="rounded-xl border border-amber-400/40 bg-amber-400/10 p-3 text-xs leading-relaxed text-amber-200">
          {workflows.length} workflow {workflows.length === 1 ? "file" : "files"} (.github/workflows). GitHub only accepts these if your token has the <span className="font-semibold">workflow</span> scope.
          <button onClick={() => onChange(setIds(excluded, workflows.map((f) => f.zipName), false))} className="mt-2 flex min-h-11 w-full items-center justify-center rounded-lg border border-amber-400/40 font-semibold text-amber-100 active:bg-amber-400/20">
            Unselect workflow files
          </button>
        </div>
      )}

      {/* search */}
      <input
        value={query}
        onChange={(e) => { setQuery(e.target.value); setLimit(PAGE); }}
        type="search"
        inputMode="search"
        placeholder="Filter files, e.g. .png or test"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        aria-label="Filter files"
        className={inputCls}
      />

      {searching && (
        <div className="flex items-center justify-between gap-2 text-xs text-stone-500">
          <span>{found.total} match{found.total === 1 ? "" : "es"}{found.total > SEARCH_MAX ? ` (showing ${SEARCH_MAX})` : ""}</span>
          {found.total > 0 && (
            <span className="flex gap-2">
              <button onClick={() => onChange(setIds(excluded, foundIds, true))} disabled={foundSelected === foundIds.length} className="min-h-11 rounded-lg border border-white/10 px-3 font-semibold text-stone-200 active:bg-white/10 disabled:opacity-35">Select</button>
              <button onClick={() => onChange(setIds(excluded, foundIds, false))} disabled={foundSelected === 0} className="min-h-11 rounded-lg border border-crimson/40 px-3 font-semibold text-red-300 active:bg-crimson/10 disabled:opacity-35">Unselect</button>
            </span>
          )}
        </div>
      )}

      {/* list */}
      <div className="max-h-[55dvh] overflow-y-auto overscroll-contain rounded-xl border border-white/10 bg-black/30" role={searching ? "list" : "tree"}>
        {searching ? (
          found.rows.length ? (
            found.rows.map((f) => {
              const on = !excluded.has(f.zipName);
              const cut = f.path.lastIndexOf("/") + 1;
              return (
                <button key={f.zipName} role="checkbox" aria-checked={on} onClick={() => onChange(setIds(excluded, [f.zipName], !on))}
                  className={`flex min-h-12 w-full items-center gap-3 border-b border-white/[.05] px-3 text-left text-xs active:bg-white/[.06] ${on ? "" : "opacity-45"}`}>
                  <Box state={on ? "on" : "off"} />
                  <span className="min-w-0 flex-1 break-all leading-snug">
                    <span className="text-stone-600">{f.path.slice(0, cut)}</span>
                    <span className="text-stone-100">{f.path.slice(cut)}</span>
                  </span>
                </button>
              );
            })
          ) : (
            <p className="px-3 py-8 text-center text-xs text-stone-600">No file matches “{query.trim()}”.</p>
          )
        ) : (
          <>
            {rows.slice(0, limit).map((row) => {
              const pad = { paddingLeft: `${row.depth * 16 + 12}px` };
              if (row.kind === "dir") {
                const st = checkState(row.selected, row.total);
                const isOpen = open.has(row.dir.path);
                return (
                  <div key={`d:${row.dir.path}`} role="treeitem" aria-expanded={isOpen} className="flex items-stretch border-b border-white/[.05]" style={pad}>
                    <button role="checkbox" aria-checked={st === "mixed" ? "mixed" : st === "on"} aria-label={`Select folder ${row.dir.name}`}
                      onClick={() => onChange(setIds(excluded, row.dir.ids, folderShouldInclude(row.selected, row.total)))}
                      className="flex min-h-12 w-10 shrink-0 items-center active:opacity-60">
                      <Box state={st} />
                    </button>
                    <button onClick={() => toggleOpen(row.dir.path)} className="flex min-h-12 min-w-0 flex-1 items-center gap-2 pr-3 text-left active:bg-white/[.06]">
                      <ChevronIcon className={`h-4 w-4 shrink-0 text-stone-500 transition-transform ${isOpen ? "" : "-rotate-90"}`} />
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-stone-100">{row.dir.name}/</span>
                      <span className="shrink-0 text-xs tabular-nums text-stone-500">{row.selected}/{row.total}</span>
                    </button>
                  </div>
                );
              }
              const on = !excluded.has(row.file.zipName);
              const name = row.file.path.slice(row.file.path.lastIndexOf("/") + 1);
              return (
                <button key={`f:${row.file.zipName}`} role="checkbox" aria-checked={on} onClick={() => onChange(setIds(excluded, [row.file.zipName], !on))}
                  className={`flex min-h-12 w-full items-center gap-3 border-b border-white/[.05] pr-3 text-left active:bg-white/[.06] ${on ? "" : "opacity-45"}`} style={pad}>
                  <Box state={on ? "on" : "off"} />
                  <span className="min-w-0 flex-1 break-all text-sm leading-snug text-stone-200">{name}</span>
                  {typeof row.file.size === "number" && <span className="shrink-0 text-[11px] tabular-nums text-stone-600">{formatBytes(row.file.size)}</span>}
                </button>
              );
            })}
            {rows.length > limit && (
              <button onClick={() => setLimit((n) => n + PAGE)} className="min-h-12 w-full text-xs font-semibold text-red-300 active:bg-white/[.06]">
                Show {Math.min(PAGE, rows.length - limit)} more ({rows.length - limit} hidden)
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
