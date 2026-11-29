import type { SkipReason } from "./types";

const JUNK_FILE = /^(\.DS_Store|Thumbs\.db|desktop\.ini|\._.*)$/i;

/** Ignore list from the brief: .DS_Store, Thumbs.db, node_modules, .git (+ macOS/Windows litter). */
export function classifyPath(path: string): SkipReason | null {
  const segs = path.split("/");
  if (segs.includes(".git")) return "git";
  if (segs.includes("node_modules")) return "node_modules";
  if (segs.includes("__MACOSX") || JUNK_FILE.test(segs[segs.length - 1])) return "junk";
  return null;
}

/** Returns a clean relative path, or null if it is unsafe (traversal, absolute, control chars, too long). */
export function sanitizeZipPath(raw: string): string | null {
  if (raw.includes("\0")) return null;
  const p = raw.replace(/\\/g, "/");
  if (p.startsWith("/") || /^[A-Za-z]:/.test(p)) return null;
  const segs = p.split("/").filter((s) => s && s !== ".");
  if (!segs.length || segs.includes("..")) return null;
  const out = segs.join("/");
  if (/[\u0000-\u001f\u007f]/.test(out) || out.length > 900) return null;
  return out;
}

export function sanitizeFolder(input: string): { ok: true; value: string } | { ok: false; error: string } {
  const t = input.trim();
  if (!t) return { ok: true, value: "" };
  const clean = sanitizeZipPath(t);
  if (!clean || clean.split("/").some((s) => s.toLowerCase() === ".git")) {
    return { ok: false, error: "Folder can't be absolute, contain “..” or point into .git." };
  }
  return { ok: true, value: clean };
}

/** Conservative on purpose: also keeps every branch name valid for the proxy allow-list. */
export function validateBranch(input: string): string | null {
  const v = input.trim().replace(/^refs\/heads\//, "");
  if (!v || v.length > 200) return null;
  if (!/^[A-Za-z0-9._/-]+$/.test(v)) return null;
  if (/(^[/.-]|[/.]$|\.\.|\/\/|\.lock$|\/\.)/.test(v)) return null;
  return v;
}

export function cleanCommitMessage(input: string): string {
  const m = input.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, 2000);
  return m || "Add project files via Zip2Git";
}

export function joinPath(folder: string, path: string): string {
  return folder ? `${folder}/${path}` : path;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const u = ["KB", "MB", "GB"];
  let i = -1;
  do {
    n /= 1024;
    i++;
  } while (n >= 1024 && i < u.length - 1);
  return `${n.toFixed(n < 10 ? 1 : 0)} ${u[i]}`;
}

/** "src/app/very/long/path/page.tsx" → "src/app/…/page.tsx" for small screens. */
export function middleTruncate(s: string, max = 38): string {
  if (s.length <= max) return s;
  const keep = max - 1;
  const head = Math.ceil(keep * 0.4);
  return `${s.slice(0, head)}…${s.slice(s.length - (keep - head))}`;
}
