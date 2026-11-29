/**
 * Archives are read fully into memory by JSZip, so this is a phone-memory limit, not a network one.
 * Raise it on desktop-only deployments with NEXT_PUBLIC_MAX_ZIP_MB.
 */
export const MAX_ZIP_BYTES = (Number(process.env.NEXT_PUBLIC_MAX_ZIP_MB) || 200) * 1024 * 1024;
export const MAX_FILES = 10_000;

/**
 * Largest single file. Blobs now go straight from the browser to api.github.com,
 * so Vercel's 4.5 MB request cap no longer applies. GitHub itself rejects blobs over 100 MB;
 * the default of 50 MB (GitHub's own warning threshold) keeps phones from running out of memory.
 */
export const MAX_BLOB_BYTES = Math.min(Number(process.env.NEXT_PUBLIC_MAX_BLOB_MB) || 50, 100) * 1024 * 1024;

/** Parallel blob uploads for small files. */
export const BLOB_CONCURRENCY = 4;
/**
 * Memory budget for files in flight at once. A file bigger than the budget is uploaded alone;
 * many small files still upload in parallel.
 */
export const INFLIGHT_BYTES_BUDGET = 32 * 1024 * 1024;
/** Assumed size when the archive doesn't reveal it up front. */
export const DEFAULT_FILE_WEIGHT = 1024 * 1024;

/** Entries per tree request. Trees are chained, so the ref still moves exactly once. */
export const TREE_CHUNK = 250;
export const SEED_PATH = ".zip2git-init";
