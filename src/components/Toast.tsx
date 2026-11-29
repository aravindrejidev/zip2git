"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";

type Kind = "success" | "warn" | "error";
interface ToastItem { id: number; kind: Kind; title: string; detail?: string }
interface Api {
  success: (title: string, detail?: string) => void;
  warn: (title: string, detail?: string) => void;
  error: (title: string, detail?: string) => void;
}

const Ctx = createContext<Api | null>(null);
export const useToast = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("useToast must be used inside <ToastProvider>");
  return c;
};

const STYLE: Record<Kind, { bar: string; icon: string }> = {
  success: { bar: "bg-emerald-400", icon: "OK" },
  warn: { bar: "bg-amber-400", icon: "!!" },
  error: { bar: "bg-crimson", icon: "ERR" },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setItems((l) => l.filter((t) => t.id !== id)), []);
  const push = useCallback((kind: Kind, title: string, detail?: string) => {
    const id = nextId.current++;
    setItems((l) => [...l.slice(-2), { id, kind, title, detail }]); // never more than 3 on a small screen
    setTimeout(() => dismiss(id), kind === "error" ? 9000 : 4500);
  }, [dismiss]);

  const api = useMemo<Api>(() => ({
    success: (t, d) => push("success", t, d),
    warn: (t, d) => push("warn", t, d),
    error: (t, d) => push("error", t, d),
  }), [push]);

  return (
    <Ctx.Provider value={api}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 z-[100] flex flex-col items-center gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]"
        aria-live="polite"
      >
        {items.map((t) => (
          <button
            key={t.id}
            onClick={() => dismiss(t.id)}
            role={t.kind === "error" ? "alert" : "status"}
            className="glass pointer-events-auto flex w-full max-w-md animate-toast items-stretch overflow-hidden rounded-xl bg-black/70 text-left"
          >
            <span className={`w-1 shrink-0 ${STYLE[t.kind].bar}`} />
            <span className="min-w-0 flex-1 px-3 py-3">
              <span className="block text-sm font-semibold text-stone-100">{t.title}</span>
              {t.detail && <span className="mt-0.5 block break-words text-xs leading-relaxed text-stone-400">{t.detail}</span>}
            </span>
          </button>
        ))}
      </div>
    </Ctx.Provider>
  );
}
