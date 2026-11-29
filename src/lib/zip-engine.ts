import type JSZip from "jszip";
import { MAX_BLOB_BYTES, MAX_FILES, MAX_ZIP_BYTES } from "./limits";
import { classifyPath, formatBytes, sanitizeZipPath } from "./paths";
import type { FileMode, PlannedFile, SkippedFile, ZipPlan } from "./types";

/** JSZip is loaded on demand, so the first paint stays small on slow mobile networks. */
export async function loadZip(file: File): Promise<JSZip> {
  if (file.size > MAX_ZIP_BYTES) {
    throw new Error(`This archive is ${formatBytes(file.size)}. The limit on phones is ${formatBytes(MAX_ZIP_BYTES)}.`);
  }
  const { default: JSZipCtor } = await import("jszip");
  try {
    return await JSZipCtor.loadAsync(file);
  } catch {
    throw new Error("Could not read this file as a ZIP archive. It may be corrupt or password-protected.");
  }
}

/**
 * Pure planning step: nothing is decompressed here. We only look at names,
 * so even a huge archive is planned in milliseconds and with almost no memory.
 */
export function planZip(zip: JSZip, { stripRoot }: { stripRoot: boolean }): ZipPlan {
  const names = Object.keys(zip.files).filter((n) => !zip.files[n].dir);
  if (names.length > MAX_FILES) {
    throw new Error(`This archive has ${names.length.toLocaleString()} files. The limit is ${MAX_FILES.toLocaleString()}.`);
  }

  const skipped: SkippedFile[] = [];
  const kept: { zipName: string; path: string; mode: FileMode; size?: number }[] = [];

  for (const zipName of names) {
    const entry = zip.files[zipName];
    const path = sanitizeZipPath(zipName);
    if (!path) { skipped.push({ path: zipName, reason: "unsafe_path" }); continue; }

    const reason = classifyPath(path);
    if (reason) { skipped.push({ path, reason }); continue; }

    // Size is stored in the central directory; JSZip keeps it on a private field.
    const size = (entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize;
    if (typeof size === "number" && size > MAX_BLOB_BYTES) { skipped.push({ path, reason: "too_large" }); continue; }

    kept.push({ zipName, path, mode: modeOf(entry.unixPermissions), size: typeof size === "number" ? size : undefined });
  }

  let root: string | null = null;
  if (stripRoot && kept.length > 0 && kept.every((f) => f.path.includes("/"))) {
    const first = kept[0].path.split("/")[0];
    if (kept.every((f) => f.path.split("/")[0] === first)) root = first;
  }

  const files: PlannedFile[] = kept.map((f) => ({
    zipName: f.zipName,
    mode: f.mode,
    size: f.size,
    path: root ? f.path.slice(root.length + 1) : f.path,
  }));

  return { files, skipped, strippedRoot: root };
}

/** Executable bits and symlinks survive the trip (same behaviour as the original Zip2Git). */
function modeOf(perm: number | string | null | undefined): FileMode {
  // JSZip types this as number | string | null (a string is an octal literal such as "755").
  const n = typeof perm === "string" ? parseInt(perm, 8) : perm;
  if (typeof n !== "number" || Number.isNaN(n)) return "100644";
  if ((n & 0o170000) === 0o120000) return "120000";
  return n & 0o111 ? "100755" : "100644";
}

/**
 * Decompresses ONE entry straight to base64 (JSZip encodes in chunks internally), skipping the
 * Uint8Array -> binary string -> btoa chain that would triple peak memory on big files.
 */
export async function readEntryBase64(zip: JSZip, zipName: string): Promise<string> {
  const entry = zip.files[zipName];
  if (!entry) throw new Error(`“${zipName}” disappeared from the archive.`);
  return entry.async("base64");
}

/** Builds the blob request body as a Blob so the (possibly huge) base64 string is not copied again by JSON.stringify. */
export function blobRequestBody(base64: string): Blob {
  return new Blob(['{"encoding":"base64","content":"', base64, '"}'], { type: "application/json" });
}
