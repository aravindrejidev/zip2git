"use client";

import { useEffect, useState } from "react";
import { GithubIcon, KeyIcon, EyeIcon, EyeOffIcon } from "./icons";
import { Button, Sheet, inputCls, scrollIntoViewOnFocus } from "./ui";
import type { AuthMethod } from "@/lib/types";

const PREF_KEY = "z2g_auth_pref"; // not sensitive: just remembers which button to highlight

interface Props {
  open: boolean;
  /** false on first run (cannot be skipped), true when switching from settings */
  dismissible: boolean;
  oauthEnabled: boolean;
  configProblem?: string | null;
  currentMethod: AuthMethod | null;
  onToken: (token: string) => Promise<string | null>;
  onClose: () => void;
}

export function AuthGate({ open, dismissible, oauthEnabled, configProblem, currentMethod, onToken, onClose }: Props) {
  const [step, setStep] = useState<"choose" | "pat">("choose");
  const [token, setToken] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<AuthMethod | null>(null);

  useEffect(() => {
    if (!open) { setStep("choose"); setToken(""); setShow(false); setError(null); return; }
    try {
      const v = localStorage.getItem(PREF_KEY);
      if (v === "oauth" || v === "pat") setLast(v);
    } catch { /* storage blocked: fine */ }
  }, [open]);

  const remember = (m: AuthMethod) => { try { localStorage.setItem(PREF_KEY, m); } catch { /* ignore */ } };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const value = token.trim();
    if (!value || busy) return;
    setBusy(true);
    setError(null);
    const err = await onToken(value);
    setBusy(false);
    if (err) { setError(err); return; }
    setToken(""); // wipe the secret from component state immediately
    remember("pat");
    onClose();
  }

  return (
    <Sheet open={open} onClose={onClose} dismissible={dismissible} title="Connect GitHub">
      {step === "choose" ? (
        <div className="space-y-3">
          {configProblem && (
            <p role="alert" className="rounded-xl border border-crimson/50 bg-crimson/10 p-3 text-xs leading-relaxed text-red-300">{configProblem}</p>
          )}
          <div className="pb-2">
            <h2 className="text-lg font-semibold text-stone-100">{dismissible ? "Switch sign-in method" : "Connect GitHub"}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-stone-400">Pick how Zip2Git should reach your repositories. You can change this any time from settings.</p>
          </div>

          {oauthEnabled ? (
            <a
              href="/api/auth/github/login"
              onClick={() => remember("oauth")}
              className="flex min-h-16 items-center gap-3 rounded-2xl border border-crimson/60 bg-crimson/10 px-4 py-3 transition active:scale-[.98]"
            >
              <GithubIcon className="h-6 w-6 shrink-0 text-stone-100" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-stone-100">Login with GitHub{currentMethod === "oauth" ? " (current)" : last === "oauth" ? " (last used)" : ""}</span>
                <span className="block text-xs text-stone-400">Approve access in GitHub. No token to copy.</span>
              </span>
            </a>
          ) : (
            <div className="flex min-h-16 items-center gap-3 rounded-2xl border border-white/10 bg-white/[.02] px-4 py-3 opacity-60">
              <GithubIcon className="h-6 w-6 shrink-0" />
              <span className="text-xs text-stone-400">GitHub login isn’t set up on this server. Use a token instead.</span>
            </div>
          )}

          <button
            onClick={() => setStep("pat")}
            className="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-white/10 bg-white/[.04] px-4 py-3 text-left transition active:scale-[.98]"
          >
            <KeyIcon className="h-6 w-6 shrink-0 text-stone-100" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-stone-100">Use a Personal Access Token{currentMethod === "pat" ? " (current)" : last === "pat" ? " (last used)" : ""}</span>
              <span className="block text-xs text-stone-400">Paste a token you created on GitHub.</span>
            </span>
          </button>

          {dismissible && <Button variant="ghost" className="w-full" onClick={onClose}>Cancel</Button>}
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4" autoComplete="off">
          <div>
            <h2 className="text-lg font-semibold text-stone-100">Paste your token</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-stone-400">
              Needs the <span className="text-stone-200">repo</span> scope (classic) or <span className="text-stone-200">Contents: read &amp; write</span> (fine-grained).{" "}
              <a className="text-red-400 underline underline-offset-2" href="https://github.com/settings/tokens/new?scopes=repo&description=Zip2Git" target="_blank" rel="noopener noreferrer">Create one on GitHub</a>
            </p>
          </div>

          <div>
            <label htmlFor="z2g-token" className="mb-1.5 block text-xs font-medium text-stone-400">Token</label>
            <div className="relative">
              <input
                id="z2g-token"
                name="z2g-token"
                type={show ? "text" : "password"}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                onFocus={scrollIntoViewOnFocus}
                placeholder="ghp_… or github_pat_…"
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="go"
                className={`${inputCls} pr-12`}
                aria-invalid={!!error}
                aria-describedby={error ? "z2g-token-err" : undefined}
              />
              <button
                type="button"
                onClick={() => setShow((s) => !s)}
                aria-label={show ? "Hide token" : "Show token"}
                className="absolute right-0 top-0 flex h-12 w-12 items-center justify-center text-stone-500"
              >
                {show ? <EyeOffIcon /> : <EyeIcon />}
              </button>
            </div>
            {error && <p id="z2g-token-err" role="alert" className="mt-1.5 text-xs text-red-400">{error}</p>}
          </div>

          {configProblem && <p role="alert" className="rounded-xl border border-crimson/50 bg-crimson/10 p-3 text-xs leading-relaxed text-red-300">{configProblem}</p>}

          <p className="rounded-xl border border-white/10 bg-black/40 p-3 text-xs leading-relaxed text-stone-500">
            The token is checked with GitHub, then sealed into an encrypted, httpOnly cookie. It is never written to browser storage and page scripts cannot read it.
          </p>

          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={() => { setStep("choose"); setError(null); }}>Back</Button>
            <Button type="submit" className="flex-1" busy={busy} disabled={!token.trim()}>Connect</Button>
          </div>
        </form>
      )}
    </Sheet>
  );
}
