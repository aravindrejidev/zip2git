import { joinPath } from "./paths";
import type { PlannedFile } from "./types";

/** Folder tree built once per archive. Selection state lives outside, as a set of EXCLUDED zip names. */
export interface DirNode {
  name: string;
  path: string;
  dirs: DirNode[];
  files: PlannedFile[];
  /** zipName of every file below this folder (any depth) */
  ids: string[];
}

export type Row =
  | { kind: "dir"; dir: DirNode; depth: number; selected: number; total: number }
  | { kind: "file"; file: PlannedFile; depth: number };

export function buildTree(files: PlannedFile[]): DirNode {
  const root: DirNode = { name: "", path: "", dirs: [], files: [], ids: [] };
  const index = new Map<string, DirNode>([["", root]]);

  for (const f of files) {
    const parts = f.path.split("/");
    parts.pop(); // file name
    let cur = root;
    cur.ids.push(f.zipName);
    let acc = "";
    for (const part of parts) {
      acc = acc ? `${acc}/${part}` : part;
      let next = index.get(acc);
      if (!next) {
        next = { name: part, path: acc, dirs: [], files: [], ids: [] };
        index.set(acc, next);
        cur.dirs.push(next);
      }
      next.ids.push(f.zipName);
      cur = next;
    }
    cur.files.push(f);
  }

  const sort = (d: DirNode) => {
    d.dirs.sort((a, b) => a.name.localeCompare(b.name));
    d.files.sort((a, b) => a.path.localeCompare(b.path));
    d.dirs.forEach(sort);
  };
  sort(root);
  return root;
}

export function countSelected(ids: readonly string[], excluded: ReadonlySet<string>): number {
  let n = 0;
  for (const id of ids) if (!excluded.has(id)) n++;
  return n;
}

/** Visible rows for the current set of open folders. Collapsed folders cost nothing. */
export function flattenRows(root: DirNode, open: ReadonlySet<string>, excluded: ReadonlySet<string>): Row[] {
  const out: Row[] = [];
  const walk = (d: DirNode, depth: number) => {
    for (const sub of d.dirs) {
      out.push({ kind: "dir", dir: sub, depth, total: sub.ids.length, selected: countSelected(sub.ids, excluded) });
      if (open.has(sub.path)) walk(sub, depth + 1);
    }
    for (const f of d.files) out.push({ kind: "file", file: f, depth });
  };
  walk(root, 0);
  return out;
}

export function allDirPaths(root: DirNode): string[] {
  const out: string[] = [];
  const walk = (d: DirNode) => d.dirs.forEach((s) => { out.push(s.path); walk(s); });
  walk(root);
  return out;
}

/** include=true removes the ids from the excluded set (selects them); false adds them (unselects). */
export function setIds(excluded: ReadonlySet<string>, ids: readonly string[], include: boolean): Set<string> {
  const next = new Set(excluded);
  for (const id of ids) {
    if (include) next.delete(id);
    else next.add(id);
  }
  return next;
}

export type CheckState = "on" | "off" | "mixed";
export const checkState = (selected: number, total: number): CheckState => (selected === 0 ? "off" : selected === total ? "on" : "mixed");

/** Folder checkbox behaviour: fully selected -> unselect all; otherwise select all. */
export const folderShouldInclude = (selected: number, total: number) => selected !== total;

export function searchFiles(files: readonly PlannedFile[], query: string, limit: number): { rows: PlannedFile[]; total: number } {
  const q = query.trim().toLowerCase();
  if (!q) return { rows: [], total: 0 };
  const all = files.filter((f) => f.path.toLowerCase().includes(q));
  return { rows: all.slice(0, limit), total: all.length };
}

/** Files that end up under .github/workflows at the repo root (these need the "workflow" token scope). */
export function workflowFiles(files: readonly PlannedFile[], subfolder: string): PlannedFile[] {
  return files.filter((f) => joinPath(subfolder, f.path).toLowerCase().startsWith(".github/workflows/"));
}

export function sumKnownBytes(files: readonly PlannedFile[]): { bytes: number; unknown: number } {
  let bytes = 0;
  let unknown = 0;
  for (const f of files) {
    if (typeof f.size === "number") bytes += f.size;
    else unknown++;
  }
  return { bytes, unknown };
}
