import type JSZip from "jszip";
import { GhError, gh, sleep, type Opts } from "./github-client";
import { BLOB_CONCURRENCY, DEFAULT_FILE_WEIGHT, INFLIGHT_BYTES_BUDGET, MAX_BLOB_BYTES, SEED_PATH, TREE_CHUNK } from "./limits";
import { workflowFiles } from "./file-tree";
import { joinPath } from "./paths";
import type { FileMode, PlannedFile, PushProgress, PushResult } from "./types";
import { blobRequestBody, readEntryBase64 } from "./zip-engine";

export interface PushParams {
  owner: string;
  repo: string;
  defaultBranch: string;
  branch: string;
  message: string;
  subfolder: string;
  /** In-memory GitHub token. Every request of the push goes straight to api.github.com with it. */
  token: string;
  zip: JSZip;
  files: PlannedFile[];
  onProgress: (p: PushProgress) => void;
  onLog?: (line: string, level?: "info" | "warn") => void;
  signal: AbortSignal;
}

interface Head { commitSha: string; treeSha: string }
type HeadResult = Head | "missing" | "empty";
interface TreeItem { path: string; mode: FileMode | "100644"; type: "blob"; sha: string | null }
type Call = <T>(path: string, o?: Opts) => Promise<T>;

const enc = (branch: string) => branch.split("/").map(encodeURIComponent).join("/");

async function getHead(call: Call, base: string, branch: string): Promise<HeadResult> {
  try {
    const ref = await call<{ object: { sha: string } }>(`${base}/git/ref/heads/${enc(branch)}`, { retries: 2 });
    const commit = await call<{ tree: { sha: string } }>(`${base}/git/commits/${ref.object.sha}`, { retries: 2 });
    return { commitSha: ref.object.sha, treeSha: commit.tree.sha };
  } catch (e) {
    if (e instanceof GhError && e.status === 404) return "missing";
    if (e instanceof GhError && e.status === 409) return "empty"; // "Git Repository is empty."
    throw e;
  }
}

/** The Git Data API refuses to work in a repo with zero commits, so create one first. */
async function seedEmptyRepo(call: Call, base: string, branch: string) {
  const url = `${base}/contents/${SEED_PATH}`;
  const body = { message: "Initialize repository (Zip2Git)", content: btoa("temporary file created by Zip2Git\n") };
  try {
    await call(url, { method: "PUT", body: { ...body, branch }, retries: 2 });
  } catch (e) {
    if (e instanceof GhError && (e.status === 404 || e.status === 422)) await call(url, { method: "PUT", body, retries: 2 });
    else throw e;
  }
}

/**
 * GitHub's Git database is replicated: a blob or tree created a moment ago can briefly answer
 * 404/422 on the next call. Retry those a couple of times before treating them as real errors.
 */
async function withReplicaRetry<T>(fn: () => Promise<T>, signal: AbortSignal, onLog?: PushParams["onLog"]): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof GhError && (e.status === 404 || e.status === 422) && attempt < 2) {
        onLog?.("GitHub is still indexing the uploaded files. Retrying…", "warn");
        await sleep(1500 * (attempt + 1), signal);
        continue;
      }
      throw e;
    }
  }
}

/**
 * Limits how many bytes are being decompressed/uploaded at the same time.
 * Small files run in parallel; a file larger than the budget runs alone.
 */
class ByteGate {
  private used = 0;
  private waiters: (() => void)[] = [];
  constructor(private budget: number) {}

  async acquire(weight: number, signal: AbortSignal): Promise<number> {
    const w = Math.min(weight, this.budget);
    while (this.used > 0 && this.used + w > this.budget) {
      await new Promise<void>((r) => this.waiters.push(r));
      signal.throwIfAborted();
    }
    this.used += w;
    return w;
  }

  release(w: number) {
    this.used -= w;
    this.waiters.splice(0).forEach((r) => r());
  }
}

/**
 * Atomic push: blobs -> chained trees -> ONE commit -> ONE ref update.
 * Until the final ref update the repository is untouched, so a dropped
 * connection or a cancel can never leave a half-written branch behind.
 *
 * Every request goes directly from the browser to api.github.com, so payload size is only
 * limited by GitHub (100 MB per blob) and by the phone's memory.
 */
export async function pushZip(p: PushParams): Promise<PushResult> {
  const { owner, repo, branch, signal, onProgress, onLog } = p;
  const base = `repos/${owner}/${repo}`;
  const total = p.files.length;
  const call: Call = (path, o) => gh(path, { ...o, token: p.token, signal });

  // Workflow files need the "workflow" token scope; GitHub tends to answer with a confusing 404.
  const workflows = workflowFiles(p.files, p.subfolder).map((f) => joinPath(p.subfolder, f.path));
  if (workflows.length) onLog?.(`Includes ${workflows.length} workflow file(s). GitHub needs the “workflow” token scope for these.`, "warn");

  // 1 - where are we building from?
  onProgress({ phase: "prepare", done: 0, total: 1, message: "Reading branch…" });
  let head = await getHead(call, base, branch);
  let seeded = false;

  if (head === "empty") {
    onLog?.("Repository is empty. Creating a temporary first commit (GitHub needs one).", "warn");
    await seedEmptyRepo(call, base, branch);
    seeded = true;
    head = await getHead(call, base, branch);
    if (head === "empty") throw new Error("The repository still looks empty after the first commit. Try again in a moment.");
  }

  let forkedFrom: string | null = null;
  const branchExists = head !== "missing";
  if (head === "missing") {
    const def = await getHead(call, base, p.defaultBranch);
    if (typeof def === "string") throw new Error(`Base branch “${p.defaultBranch}” was not found.`);
    head = def; // new branch starts from the default branch, like `git checkout -b`
    forkedFrom = p.defaultBranch;
    onLog?.(`Branch “${branch}” doesn't exist yet. It will be created from “${p.defaultBranch}”.`);
  }
  const parent: Head = head;

  // 2 - blobs. Each file is decompressed -> uploaded -> released, under a memory budget.
  const items: (TreeItem | undefined)[] = new Array(total);
  const tooLarge: string[] = [];
  const gate = new ByteGate(INFLIGHT_BYTES_BUDGET);
  let next = 0;
  let done = 0;
  let failed = false;

  async function worker() {
    while (!failed) {
      signal.throwIfAborted();
      const i = next++;
      if (i >= total) return;
      const f = p.files[i];

      const weight = await gate.acquire(f.size ?? DEFAULT_FILE_WEIGHT, signal);
      try {
        if (failed) return;
        onProgress({ phase: "blobs", done, total, index: i + 1, file: f.path, message: `Processing file ${i + 1} of ${total}` });

        let b64: string | null = await readEntryBase64(p.zip, f.zipName);
        if (Math.floor((b64.length * 3) / 4) > MAX_BLOB_BYTES) {
          tooLarge.push(f.path);
        } else {
          const blob = await call<{ sha: string }>(`${base}/git/blobs`, {
            method: "POST",
            rawBody: blobRequestBody(b64),
            retries: 4,
            onRetry: (s) => onLog?.(`GitHub asked us to slow down. Retrying in ${s}s…`, "warn"),
          });
          items[i] = { path: joinPath(p.subfolder, f.path), mode: f.mode, type: "blob", sha: blob.sha };
        }
        b64 = null; // let the GC take it before the next file
      } catch (e) {
        failed = true;
        throw e;
      } finally {
        gate.release(weight);
      }

      done++;
      onProgress({ phase: "blobs", done, total, index: i + 1, file: f.path, message: `Processing file ${Math.min(done + 1, total)} of ${total}` });
    }
  }
  await Promise.all(Array.from({ length: Math.min(BLOB_CONCURRENCY, Math.max(total, 1)) }, worker));

  const tree = items.filter((x): x is TreeItem => !!x);
  if (!tree.length) throw new Error("Nothing to push. Every file was filtered out or too large.");
  if (seeded && branchExists) tree.push({ path: SEED_PATH, mode: "100644", type: "blob", sha: null }); // remove the placeholder again
  if (seeded && !branchExists) onLog?.(`The placeholder file ${SEED_PATH} stays on “${p.defaultBranch}”.`, "warn");

  // 3 - trees, chained in chunks so one request never gets huge
  let treeSha = parent.treeSha;
  const chunks = Math.ceil(tree.length / TREE_CHUNK);
  for (let c = 0; c < chunks; c++) {
    signal.throwIfAborted();
    onProgress({ phase: "tree", done: c, total: chunks, message: `Building tree ${c + 1} of ${chunks}` });
    try {
      const res = await withReplicaRetry(
        () => call<{ sha: string }>(`${base}/git/trees`, {
          method: "POST",
          body: { base_tree: treeSha, tree: tree.slice(c * TREE_CHUNK, (c + 1) * TREE_CHUNK) },
          retries: 3,
        }),
        signal,
        onLog,
      );
      treeSha = res.sha;
    } catch (e) {
      if (e instanceof GhError && (e.status === 404 || e.status === 422) && workflows.length) {
        throw new GhError(
          `GitHub refused the tree (${e.message}). This push includes workflow files (${workflows.slice(0, 2).join(", ")}${workflows.length > 2 ? ", …" : ""}), which GitHub only accepts when the token has the “workflow” scope. Add that scope to your token, or unselect the .github/workflows files. Nothing was changed on GitHub.`,
          e.status,
          "workflow_scope",
          e.endpoint,
        );
      }
      throw e;
    }
  }
  onProgress({ phase: "tree", done: chunks, total: chunks, message: "Tree built" });

  const branchUrl = `https://github.com/${owner}/${repo}/tree/${branch}`;
  if (treeSha === parent.treeSha && branchExists) {
    return { unchanged: true, commitSha: null, commitUrl: null, branchUrl, filesPushed: 0, tooLarge, forkedFrom };
  }

  // 4 - one commit
  signal.throwIfAborted();
  onProgress({ phase: "commit", done: 0, total: 1, message: "Creating commit…" });
  const commit = await withReplicaRetry(
    () => call<{ sha: string }>(`${base}/git/commits`, {
      method: "POST",
      body: { message: p.message, tree: treeSha, parents: [parent.commitSha] },
      retries: 3,
    }),
    signal,
    onLog,
  );

  // 5 - the only step that changes the branch
  signal.throwIfAborted();
  onProgress({ phase: "ref", done: 0, total: 1, message: "Updating branch…" });
  if (branchExists) {
    await call(`${base}/git/refs/heads/${enc(branch)}`, { method: "PATCH", body: { sha: commit.sha, force: false }, retries: 2 });
  } else {
    await call(`${base}/git/refs`, { method: "POST", body: { ref: `refs/heads/${branch}`, sha: commit.sha }, retries: 2 });
  }

  onProgress({ phase: "done", done: 1, total: 1, message: "Pushed" });
  return {
    unchanged: false,
    commitSha: commit.sha,
    commitUrl: `https://github.com/${owner}/${repo}/commit/${commit.sha}`,
    branchUrl,
    filesPushed: tree.length - (seeded && branchExists ? 1 : 0),
    tooLarge,
    forkedFrom,
  };
}
