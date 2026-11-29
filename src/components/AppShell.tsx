"use client";

import type JSZip from "jszip";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AuthGate } from "./AuthGate";
import { BranchPicker } from "./BranchPicker";
import { Dropzone } from "./Dropzone";
import { FileSelector } from "./FileSelector";
import { Header } from "./Header";
import { ProgressHud } from "./ProgressHud";
import { RepoPicker } from "./RepoPicker";
import { useToast } from "./Toast";
import { Button, Card, Field, inputCls, scrollIntoViewOnFocus } from "./ui";
import { useRepos } from "@/hooks/use-repos";
import { useSession } from "@/hooks/use-session";
import { friendlyError, isAbort } from "@/lib/github-client";
import { MAX_BLOB_BYTES } from "@/lib/limits";
import { cleanCommitMessage, sanitizeFolder, validateBranch } from "@/lib/paths";
import { pushZip } from "@/lib/push-engine";
import type { PushProgress, PushResult, RepoLite, SkipReason, ZipPlan } from "@/lib/types";
import { loadZip, planZip } from "@/lib/zip-engine";

const AUTH_ERRORS: Record<string, string> = {
  denied: "GitHub login was cancelled.",
  state: "The login session expired. Please try again.",
  exchange: "GitHub didn’t complete the login. Try again or use a token.",
  user: "Signed in, but your GitHub profile could not be read.",
  oauth_disabled: "GitHub login isn’t set up on this server. Use a token instead.",
};

const SKIP_LABEL: Record<SkipReason, string> = {
  junk: "system files",
  node_modules: "node_modules",
  git: ".git",
  unsafe_path: "unsafe paths",
  too_large: `over ${Math.round(MAX_BLOB_BYTES / 1048576)} MB`,
};

type Hud = "idle" | "running" | "done" | "error";

export function AppShell() {
  const toast = useToast();
  const { session, loginWithToken, logout, fetchToken } = useSession();
  const authed = !!session?.authenticated;
  const { repos, loading: reposLoading, error: reposError, reload } = useRepos(authed);

  const [switching, setSwitching] = useState(false);
  const [repo, setRepo] = useState<RepoLite | null>(null);
  const [branch, setBranch] = useState("");
  const [folder, setFolder] = useState("");
  const [message, setMessage] = useState("");

  const [file, setFile] = useState<File | null>(null);
  const [zip, setZip] = useState<JSZip | null>(null);
  const [plan, setPlan] = useState<ZipPlan | null>(null);
  const [stripRoot, setStripRoot] = useState(true);
  /** zip names the user has unselected; everything else is uploaded */
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(() => new Set());
  const [scanning, setScanning] = useState(false);

  const [hud, setHud] = useState<Hud>("idle");
  const [progress, setProgress] = useState<PushProgress | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [result, setResult] = useState<PushResult | null>(null);
  const [pushError, setPushError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  // The GitHub token exists in memory only while a push runs. A ref (not state) so it never re-renders.
  const tokenRef = useRef<string | null>(null);

  const [typing, setTyping] = useState(false);

  // ── surface OAuth errors once, then clean the URL ───────────────────────────
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("auth_error");
    if (!code) return;
    toast.error("Sign-in failed", AUTH_ERRORS[code] ?? "Something went wrong while signing in.");
    window.history.replaceState(null, "", window.location.pathname);
  }, [toast]);

  // ── hide the sticky push bar while the on-screen keyboard is up ─────────────
  useEffect(() => {
    const on = (e: FocusEvent) => {
      const t = e.target as HTMLInputElement | null;
      setTyping(!!t && (t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && t.type !== "file")));
    };
    const off = () => setTyping(false);
    window.addEventListener("focusin", on);
    window.addEventListener("focusout", off);
    return () => { window.removeEventListener("focusin", on); window.removeEventListener("focusout", off); };
  }, []);

  // Signed out (or token rejected) mid-push: stop, and forget the token.
  useEffect(() => {
    if (!authed) { abortRef.current?.abort(); tokenRef.current = null; setRepo(null); setBranch(""); }
  }, [authed]);

  const clearArchive = useCallback(() => { setFile(null); setZip(null); setPlan(null); setExcluded(new Set()); }, []);

  // ── ZIP selection ───────────────────────────────────────────────────────────
  async function handleFile(f: File) {
    setScanning(true);
    setFile(f);
    setZip(null);
    setPlan(null);
    setExcluded(new Set());
    try {
      const z = await loadZip(f);
      const p = planZip(z, { stripRoot });
      setZip(z);
      setPlan(p);
      if (!p.files.length) toast.warn("Nothing to push", "Every file in this archive was filtered out.");
    } catch (e) {
      clearArchive();
      toast.error("Can’t open this ZIP", friendlyError(e));
    } finally {
      setScanning(false);
    }
  }

  function toggleStrip(value: boolean) {
    setStripRoot(value);
    if (!zip) return;
    try { setPlan(planZip(zip, { stripRoot: value })); } catch (e) { toast.error("Can’t read this ZIP", friendlyError(e)); }
  }

  // ── validation ──────────────────────────────────────────────────────────────
  const folderCheck = sanitizeFolder(folder);
  const branchOk = validateBranch(branch);
  const skippedCounts = useMemo(() => {
    const c: Partial<Record<SkipReason, number>> = {};
    plan?.skipped.forEach((s) => { c[s.reason] = (c[s.reason] ?? 0) + 1; });
    return Object.entries(c) as [SkipReason, number][];
  }, [plan]);

  const selectedFiles = useMemo(() => (plan ? plan.files.filter((f) => !excluded.has(f.zipName)) : []), [plan, excluded]);

  const blocker =
    !repo ? "Choose a repository" :
    !branchOk ? "Choose a valid branch" :
    !folderCheck.ok ? "Fix the folder path" :
    !plan ? "Choose a ZIP file" :
    !plan.files.length ? "This ZIP has nothing to push" :
    !selectedFiles.length ? "Select at least one file" : null;
  const canPush = !blocker && hud === "idle" && !scanning;

  // ── push ────────────────────────────────────────────────────────────────────
  async function startPush() {
    if (!canPush || !repo || !zip || !plan || !branchOk || !folderCheck.ok) return;

    const ctl = new AbortController();
    abortRef.current = ctl;
    setHud("running");
    setProgress(null);
    setLog([]);
    setResult(null);
    setPushError(null);

    // coalesce progress into one render per frame: kind to low-end phones
    let latest: PushProgress | null = null;
    let raf = 0;
    const onProgress = (p: PushProgress) => {
      latest = p;
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; setProgress(latest); });
    };

    try {
      tokenRef.current = await fetchToken();
      const res = await pushZip({
        token: tokenRef.current,
        owner: repo.owner,
        repo: repo.name,
        defaultBranch: repo.defaultBranch,
        branch: branchOk,
        message: cleanCommitMessage(message),
        subfolder: folderCheck.value,
        zip,
        files: selectedFiles,
        signal: ctl.signal,
        onProgress,
        onLog: (line) => setLog((l) => [...l.slice(-20), line]),
      });
      if (raf) cancelAnimationFrame(raf);
      setProgress(latest);
      setResult(res);
      setHud("done");

      if (res.unchanged) toast.warn("No changes", `${repo.fullName}@${branchOk} already matches this ZIP.`);
      else toast.success(`Pushed ${res.filesPushed} ${res.filesPushed === 1 ? "file" : "files"}`, res.forkedFrom ? `New branch ${branchOk} created from ${res.forkedFrom}.` : `${repo.fullName}@${branchOk}`);
      if (res.tooLarge.length) {
        toast.warn(`${res.tooLarge.length} ${res.tooLarge.length === 1 ? "file" : "files"} skipped`, `Over ${Math.round(MAX_BLOB_BYTES / 1048576)} MB: ${res.tooLarge.slice(0, 3).join(", ")}${res.tooLarge.length > 3 ? "…" : ""}`);
      }
    } catch (e) {
      if (raf) cancelAnimationFrame(raf);
      setProgress(latest); // show the step where it really stopped, not a stale frame
      if (isAbort(e) || (e instanceof DOMException && e.name === "AbortError")) {
        setHud("idle");
        toast.warn("Push cancelled", "Nothing was changed on GitHub.");
      } else {
        const msg = friendlyError(e);
        setPushError(`${msg} Nothing was changed on GitHub.`);
        setHud("error");
        toast.error("Push failed", msg);
      }
    } finally {
      abortRef.current = null;
      tokenRef.current = null; // wipe the in-memory token as soon as the push ends, however it ended
    }
  }

  function closeHud() {
    const wasDone = hud === "done";
    setHud("idle");
    if (wasDone && !result?.unchanged) { clearArchive(); setMessage(""); }
  }

  // ── account actions ─────────────────────────────────────────────────────────
  const handleLogout = async () => { abortRef.current?.abort(); tokenRef.current = null; clearArchive(); await logout(); toast.success("Logged out"); };
  const handleReset = async () => {
    abortRef.current?.abort();
    tokenRef.current = null;
    clearArchive();
    setRepo(null); setBranch(""); setFolder(""); setMessage(""); setStripRoot(true);
    try { localStorage.clear(); } catch { /* storage blocked */ }
    await logout();
    toast.success("Zip2Git was reset");
  };

  // ── render ──────────────────────────────────────────────────────────────────
  if (!session) {
    return <div className="flex min-h-dvh items-center justify-center"><span className="h-6 w-6 animate-spin rounded-full border-2 border-white/15 border-t-crimson" aria-label="Loading" /></div>;
  }

  return (
    <div className="min-h-dvh">
      <Header session={session} onSwitch={() => setSwitching(true)} onReset={handleReset} onLogout={handleLogout} />

      <AuthGate
        open={!authed || switching}
        dismissible={authed}
        oauthEnabled={session.oauthEnabled}
        configProblem={session.configProblem}
        currentMethod={session.method}
        onToken={loginWithToken}
        onClose={() => setSwitching(false)}
      />

      {authed && (
        <main className="mx-auto max-w-xl space-y-4 px-4 pb-40 pt-5">
          <Card title="Destination" hint="Where the ZIP contents will be committed.">
            <div className="space-y-4">
              <div>
                <p className="mb-1.5 text-xs font-medium text-stone-400">Repository</p>
                <RepoPicker repos={repos} loading={reposLoading} error={reposError} value={repo} onReload={reload} onChange={(r) => { setRepo(r); setBranch(r.defaultBranch); }} />
              </div>
              <div>
                <p className="mb-1.5 text-xs font-medium text-stone-400">Branch</p>
                <BranchPicker repo={repo} value={branch} onChange={setBranch} />
              </div>
              <Field label="Target folder (optional)" hint="Leave empty to deploy at the repo root." error={folderCheck.ok ? null : folderCheck.error}>
                {(id) => (
                  <input id={id} value={folder} onChange={(e) => setFolder(e.target.value)} onFocus={scrollIntoViewOnFocus} placeholder="e.g. apps/web" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next" maxLength={200} className={inputCls} />
                )}
              </Field>
              <Field label="Commit message" hint="Defaults to “Add project files via Zip2Git”.">
                {(id) => (
                  <input id={id} value={message} onChange={(e) => setMessage(e.target.value)} onFocus={scrollIntoViewOnFocus} placeholder="Add project files via Zip2Git" enterKeyHint="done" maxLength={500} className={inputCls} />
                )}
              </Field>
            </div>
          </Card>

          <Card title="Archive" hint="Unzipped on this device. Nothing is uploaded until you push.">
            <Dropzone file={file} busy={scanning} disabled={hud === "running"} onFile={handleFile} onReject={(m) => toast.error("Not a ZIP file", m)} />
          </Card>

          {plan && !scanning && plan.files.length > 0 && (
            <Card title="Files to upload" hint="Tap to unselect anything you don’t want in this commit. Folders select everything inside.">
              <div className="space-y-4">
                <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-stone-300">
                  <input type="checkbox" checked={stripRoot} onChange={(e) => toggleStrip(e.target.checked)} className="h-5 w-5 shrink-0 accent-[#dc2626]" />
                  <span>Remove the top-level folder{plan.strippedRoot ? <span className="text-stone-500"> (“{plan.strippedRoot}/”)</span> : null}</span>
                </label>

                <FileSelector
                  key={`${file?.name}:${file?.size}:${plan.strippedRoot ?? ""}`}
                  files={plan.files}
                  excluded={excluded}
                  onChange={setExcluded}
                  subfolder={folderCheck.ok ? folderCheck.value : ""}
                />

                {skippedCounts.length > 0 && (
                  <p className="border-t border-white/10 pt-3 text-xs leading-relaxed text-stone-500">
                    Skipped automatically ({plan.skipped.length}): {skippedCounts.map(([r, n]) => `${n} ${SKIP_LABEL[r]}`).join(", ")}
                  </p>
                )}
              </div>
            </Card>
          )}
        </main>
      )}

      {authed && !typing && hud === "idle" && (
        <div className="pb-safe fixed inset-x-0 bottom-0 z-20 border-t border-white/10 bg-black/75 px-4 pt-3 backdrop-blur-xl">
          <div className="mx-auto max-w-xl">
            {blocker && <p className="mb-2 text-center text-xs text-stone-500">{blocker}</p>}
            <Button className="w-full" disabled={!canPush} onClick={startPush}>
              {plan && !blocker ? `Push ${selectedFiles.length} ${selectedFiles.length === 1 ? "file" : "files"} to ${branch}` : "Push to GitHub"}
            </Button>
          </div>
        </div>
      )}

      {hud !== "idle" && repo && (
        <ProgressHud
          state={hud}
          progress={progress}
          log={log}
          result={result}
          errorMessage={pushError}
          target={`${repo.fullName} @ ${branch}`}
          onCancel={() => abortRef.current?.abort()}
          onClose={closeHud}
        />
      )}
    </div>
  );
}
