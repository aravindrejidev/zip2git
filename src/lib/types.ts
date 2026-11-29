export type AuthMethod = "oauth" | "pat";
export type FileMode = "100644" | "100755" | "120000";

export interface SessionInfo {
  authenticated: boolean;
  login: string | null;
  avatarUrl: string | null;
  method: AuthMethod | null;
  oauthEnabled: boolean;
  /** Set when the server is missing required environment variables. */
  configProblem?: string | null;
}

export interface RepoLite {
  fullName: string;
  owner: string;
  name: string;
  isPrivate: boolean;
  defaultBranch: string;
}

export type SkipReason = "junk" | "node_modules" | "git" | "unsafe_path" | "too_large";

export interface PlannedFile {
  zipName: string; // exact name inside the archive
  path: string; // clean repo-relative path (root folder stripped if requested)
  mode: FileMode;
  size?: number; // uncompressed bytes, when the archive reveals it
}

export interface SkippedFile {
  path: string;
  reason: SkipReason;
}

export interface ZipPlan {
  files: PlannedFile[];
  skipped: SkippedFile[];
  strippedRoot: string | null;
}

export type PushPhase = "prepare" | "blobs" | "tree" | "commit" | "ref" | "done";

export interface PushProgress {
  phase: PushPhase;
  done: number; // units finished in this phase
  total: number;
  index?: number; // 1-based file currently starting (blobs phase)
  file?: string;
  message: string;
}

export interface PushResult {
  unchanged: boolean;
  commitSha: string | null;
  commitUrl: string | null;
  branchUrl: string;
  filesPushed: number;
  tooLarge: string[];
  forkedFrom: string | null;
}
