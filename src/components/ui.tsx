"use client";

import { useEffect, useId } from "react";

export function Card({ title, hint, children, className = "" }: { title?: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`glass rounded-2xl p-4 sm:p-5 ${className}`}>
      {title && (
        <header className="mb-4">
          <h2 className="text-sm font-semibold text-stone-100">{title}</h2>
          {hint && <p className="mt-1 text-xs leading-relaxed text-stone-500">{hint}</p>}
        </header>
      )}
      {children}
    </section>
  );
}

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger"; busy?: boolean };

export function Button({ variant = "primary", busy, className = "", children, disabled, ...rest }: BtnProps) {
  const base = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-40";
  const v = {
    primary: "bg-crimson text-white shadow-[0_0_28px_-6px_rgba(220,38,38,.7)] hover:bg-red-500",
    ghost: "border border-white/10 bg-white/[.04] text-stone-200 hover:bg-white/[.08]",
    danger: "border border-crimson/50 bg-crimson/10 text-red-300 hover:bg-crimson/20",
  }[variant];
  return (
    <button className={`${base} ${v} ${className}`} disabled={disabled || busy} {...rest}>
      {busy && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-hidden />}
      {children}
    </button>
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string | null; children: (id: string) => React.ReactNode }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-xs font-medium text-stone-400">{label}</label>
      {children(id)}
      {error ? <p className="mt-1.5 text-xs text-red-400">{error}</p> : hint ? <p className="mt-1.5 text-xs text-stone-600">{hint}</p> : null}
    </div>
  );
}

export const inputCls =
  "min-h-12 w-full rounded-xl border border-white/10 bg-black/50 px-3.5 text-stone-100 placeholder:text-stone-600 focus:border-crimson focus:outline-none focus:ring-1 focus:ring-crimson";

/** Keeps the field visible above the on-screen keyboard. */
export const scrollIntoViewOnFocus = (e: React.FocusEvent<HTMLElement>) => {
  const el = e.currentTarget;
  setTimeout(() => el.scrollIntoView({ block: "center", behavior: "smooth" }), 280);
};

/** Bottom sheet on phones, centred dialog on larger screens. */
export function Sheet({ open, onClose, title, children, dismissible = true }: {
  open: boolean; onClose: () => void; title: string; children: React.ReactNode; dismissible?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && dismissible) onClose(); };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden"; // no scroll-through on touch
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [open, onClose, dismissible]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" onClick={dismissible ? onClose : undefined} />
      <div className="glass pb-safe relative max-h-[92dvh] w-full max-w-md animate-sheet overflow-y-auto overscroll-contain rounded-t-3xl bg-[#0d0d0d]/95 p-5 sm:rounded-3xl">
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/15 sm:hidden" aria-hidden />
        {children}
      </div>
    </div>
  );
}
