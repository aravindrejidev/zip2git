"use client";

import { CheckIcon } from "./icons";
import { Button } from "./ui";
import { middleTruncate } from "@/lib/paths";
import type { PushPhase, PushProgress, PushResult } from "@/lib/types";

const SEGMENTS = 28;
const STEPS: { phase: PushPhase; label: string; weight: number }[] = [
  { phase: "prepare", label: "Read branch", weight: 5 },
  { phase: "blobs", label: "Upload files", weight: 75 },
  { phase: "tree", label: "Build tree", weight: 10 },
  { phase: "commit", label: "Create commit", weight: 5 },
  { phase: "ref", label: "Update branch", weight: 5 },
];

function overall(p: PushProgress | null): number {
  if (!p) return 0;
  if (p.phase === "done") return 100;
  let pct = 0;
  for (const s of STEPS) {
    if (s.phase === p.phase) return pct + s.weight * (p.total ? p.done / p.total : 0);
    pct += s.weight;
  }
  return pct;
}

interface Props {
  state: "running" | "done" | "error";
  progress: PushProgress | null;
  log: string[];
  result: PushResult | null;
  errorMessage: string | null;
  target: string;
  onCancel: () => void;
  onClose: () => void;
}

export function ProgressHud({ state, progress, log, result, errorMessage, target, onCancel, onClose }: Props) {
  const pct = state === "done" ? 100 : overall(progress);
  const filled = Math.round((pct / 100) * SEGMENTS);
  const currentIdx = STEPS.findIndex((s) => s.phase === progress?.phase);

  return (
    <div className="fixed inset-0 z-40 flex items-end bg-ink/95 sm:items-center sm:justify-center" role="dialog" aria-modal="true" aria-label="Push progress">
      <div className="pb-safe pt-safe mx-auto flex max-h-dvh w-full max-w-md flex-col gap-5 overflow-y-auto p-4">
        <div className="glass ticks rounded-2xl p-5">
          <p className="truncate text-xs text-stone-500">{target}</p>

          <div className="mt-3 flex items-end justify-between gap-3">
            <p className="text-2xl font-semibold text-stone-100" aria-live="polite">
              {state === "done" ? (result?.unchanged ? "No changes" : "Pushed") : state === "error" ? "Stopped" : progress?.phase === "blobs" ? `${progress.done}/${progress.total}` : progress?.message ?? "Starting…"}
            </p>
            <p className="text-sm tabular-nums text-crimson">{Math.round(pct)}%</p>
          </div>

          {/* segmented HUD bar */}
          <div className="mt-4 flex gap-[3px]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label="Push progress">
            {Array.from({ length: SEGMENTS }, (_, i) => (
              <span
                key={i}
                className={`h-6 flex-1 rounded-[2px] transition-colors duration-200 ${i < filled ? "bg-crimson" : "bg-white/[.07]"} ${state === "running" && i === filled - 1 ? "animate-tick" : ""}`}
              />
            ))}
          </div>

          {state === "running" && progress && (
            <div className="mt-4 space-y-1" aria-live="polite">
              <p className="text-sm text-stone-200">{progress.message}</p>
              {progress.file && <p className="truncate text-xs text-stone-500" title={progress.file}>{middleTruncate(progress.file)}</p>}
            </div>
          )}
          {state === "error" && <p role="alert" className="mt-4 break-words text-sm leading-relaxed text-red-300">{errorMessage}</p>}
        </div>

        <ol className="glass space-y-2.5 rounded-2xl p-4">
          {STEPS.map((s, i) => {
            const complete = state === "done" || (currentIdx > i && currentIdx !== -1);
            const active = state === "running" && currentIdx === i;
            const failed = state === "error" && currentIdx === i;
            return (
              <li key={s.phase} className="flex items-center gap-3 text-sm">
                <span className={`flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-bold ${complete ? "border-crimson bg-crimson text-white" : failed ? "border-crimson bg-crimson/20 text-red-300" : active ? "border-crimson text-crimson" : "border-white/15 text-stone-600"}`}>
                  {complete ? <CheckIcon className="h-3 w-3" /> : failed ? "!" : active ? <span className="h-1.5 w-1.5 animate-tick rounded-full bg-crimson" /> : null}
                </span>
                <span className={complete || active ? "text-stone-100" : failed ? "text-red-300" : "text-stone-600"}>{s.label}{failed ? " (failed here)" : ""}</span>
              </li>
            );
          })}
        </ol>

        {log.length > 0 && (
          <ul className="space-y-1 px-1 text-xs text-stone-500" aria-live="polite">
            {log.slice(-3).map((l, i) => <li key={`${i}-${l}`} className="break-words">{l}</li>)}
          </ul>
        )}

        {state === "running" ? (
          <Button variant="ghost" onClick={onCancel}>Cancel push</Button>
        ) : (
          <div className="space-y-2">
            {state === "done" && result?.commitUrl && (
              <a href={result.commitUrl} target="_blank" rel="noopener noreferrer" className="flex min-h-12 items-center justify-center rounded-xl bg-crimson px-5 text-sm font-semibold text-white active:scale-[.98]">
                View commit on GitHub
              </a>
            )}
            {state === "done" && !result?.commitUrl && (
              <a href={result?.branchUrl} target="_blank" rel="noopener noreferrer" className="flex min-h-12 items-center justify-center rounded-xl border border-white/10 px-5 text-sm font-semibold text-stone-200">
                Open branch
              </a>
            )}
            <Button variant="ghost" className="w-full" onClick={onClose}>{state === "done" ? "Done" : "Back"}</Button>
          </div>
        )}
      </div>
    </div>
  );
}
