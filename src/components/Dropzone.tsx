"use client";

import { useState } from "react";
import { UploadIcon } from "./icons";
import { formatBytes } from "@/lib/paths";

interface Props {
  file: File | null;
  busy?: boolean;
  disabled?: boolean;
  onFile: (f: File) => void;
  onReject: (message: string) => void;
}

export function Dropzone({ file, busy, disabled, onFile, onReject }: Props) {
  const [over, setOver] = useState(false);

  function take(f: File | undefined | null) {
    if (!f) return;
    // Android/iOS file managers often report an empty or generic MIME type, so trust the extension.
    if (!/\.zip$/i.test(f.name)) return onReject("That isn’t a .zip file. Pick a ZIP archive from your files.");
    onFile(f);
  }

  return (
    // A <label> wrapping the input is the most reliable way to open the native picker on iOS Safari and Android WebViews.
    <label
      onDragOver={(e) => { e.preventDefault(); if (!disabled) setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); if (!disabled) take(e.dataTransfer.files?.[0]); }}
      className={`flex cursor-pointer items-center justify-center rounded-2xl border transition active:scale-[.99] ${
        file && !busy ? "min-h-16 justify-between gap-3 border-white/15 bg-white/[.03] px-4 py-3 text-left" : "min-h-40 flex-col gap-3 border-dashed px-4 py-6 text-center"
      } ${over ? "border-crimson bg-crimson/10" : file && !busy ? "" : "border-white/20 bg-black/30"} ${disabled ? "pointer-events-none opacity-50" : ""}`}
    >
      <input
        type="file"
        accept=".zip,application/zip,application/x-zip-compressed,application/octet-stream"
        className="sr-only"
        disabled={disabled}
        onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; /* allow re-picking the same file */ }}
      />
      {busy ? (
        <>
          <span className="h-7 w-7 animate-spin rounded-full border-2 border-white/20 border-t-crimson" aria-hidden />
          <span className="text-sm text-stone-300">Reading archive…</span>
        </>
      ) : file ? (
        <>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-stone-100">{file.name}</span>
            <span className="block text-xs text-stone-500">{formatBytes(file.size)}</span>
          </span>
          <span className="shrink-0 rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-stone-200">Change</span>
        </>
      ) : (
        <>
          <UploadIcon className="h-7 w-7 text-crimson" />
          <span className="text-sm font-semibold text-stone-100">Choose a ZIP from your phone</span>
          <span className="text-xs text-stone-500">Opens your Files app. On desktop you can also drop it here.</span>
        </>
      )}
    </label>
  );
}
