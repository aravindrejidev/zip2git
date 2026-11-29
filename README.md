# Zip2Git 2.0

Drop a ZIP, land it on GitHub as one atomic commit. Rebuilt on Next.js (App Router), mobile-first.

## Run

```bash
npm install
cp .env.example .env.local      # then fill in SESSION_SECRET and APP_URL
npm run dev                     # http://localhost:3000
```

`SESSION_SECRET`: `openssl rand -base64 48`

### "Login with GitHub" (optional)

1. GitHub → Settings → Developer settings → OAuth Apps → New OAuth App
2. Authorization callback URL: `<APP_URL>/api/auth/github/callback`
3. Put the Client ID / Secret in `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`

Without them the app runs in token-only mode and the OAuth button is disabled.

### Troubleshooting

- **"Server setup incomplete" banner / sign-in fails:** `SESSION_SECRET` is missing or shorter than 32 characters (`APP_URL` is also needed for GitHub login). Environment variables only apply to **new** deployments, so redeploy after adding them.

- **Push stops with “Not Found” at "Build tree":** the message now names the GitHub call that failed. The most common cause is a ZIP that contains `.github/workflows/*` files while the token lacks the **workflow** scope (classic token) or **Workflows: write** permission (fine-grained). Either add that permission, or use the *Unselect workflow files* button in the file list.
- **“The branch changed on GitHub while you were uploading”:** someone (or another push) updated the branch mid-upload. Nothing was overwritten; run the push again.

### Deploy (Vercel)

Set `APP_URL` (your production URL), `SESSION_SECRET`, and the optional OAuth variables. Update the OAuth App's callback URL to match.

## How the token is handled

| Concern | What happens |
| --- | --- |
| At rest | Only inside an AES-256-GCM encrypted, `httpOnly`, `Secure`, `SameSite=Lax` cookie (`__Host-` prefixed in production). Never in `localStorage`, never in React state. |
| During a push | `POST /api/auth/token` hands the token to the page, which keeps it in a `useRef` (memory only) for that one push and wipes it when the push ends, is cancelled, fails, or you log out. Blobs, trees, commits and refs then go **directly** browser → `api.github.com`, so there is no serverless body limit. |
| Browsing | Repo and branch lists still use the read-only server proxy (`/api/github/*`, GET allow-list), so the token is in the browser only while pushing. |
| XSS | While a push runs, a script injected into the page could read the in-memory token, so XSS prevention matters more than before: per-request CSP nonce + `strict-dynamic`, no inline handlers, no `dangerouslySetInnerHTML`. `connect-src` allows only this origin and `api.github.com`. |
| CSRF | State-changing routes and the token endpoint check `Origin`, require a custom header, and the token endpoint also checks `Sec-Fetch-Site`. |
| OAuth | `state` + PKCE (S256), single-use sealed cookie, redirect URI built from `APP_URL`, fixed error codes only. |
| Logout | Clears the cookie and revokes the OAuth token at GitHub. |
| Session lifetime | 12 h by default (`SESSION_TTL_HOURS`). |

## File selection

After a ZIP is read you get a folder tree with checkboxes (tri-state folders, search, All / None). Unselected files are never read or uploaded. Folders start collapsed for big archives, and long lists render 300 rows at a time, so 10,000-file archives stay light on a phone.

## Push engine

1. Read branch head (new branch → forks from default branch; empty repo → temporary seed commit, removed in the same push)
2. Upload blobs directly to GitHub. Small files go 4 at a time; a memory budget (32 MB in flight) means a big file uploads alone. Each file is decompressed to base64, uploaded, then released.
3. Build the tree in chained chunks of 250 entries
4. One commit
5. One ref update (`force: false`). Cancel or failure before this step leaves the branch untouched.

## Known limits

- Single file: 50 MB by default (`NEXT_PUBLIC_MAX_BLOB_MB`, hard cap 100 MB = GitHub's limit). Bigger files are skipped and reported. A 50 MB file needs roughly 150 MB of browser memory at its peak, so very old phones may struggle.
- Archive: 200 MB / 10,000 files by default (JSZip holds the whole archive in memory).
- Browsers must be able to reach `api.github.com` (CORS is supported by GitHub). Corporate proxies that block it will show "Network error".
- Branch names are limited to `A-Z a-z 0-9 . _ - /`.
- OAuth Apps can only request the coarse `repo` scope. Use a fine-grained PAT if you want per-repo access.

## Layout

```
middleware.ts                  CSP nonce
src/app/api/auth/*             OAuth login/callback, PAT login, session/logout, push token
src/app/api/github/[...path]   read-only allow-listed GitHub proxy (browsing)
src/lib/server/*               crypto, cookie session, CSRF guard
src/lib/{zip,push}-engine.ts   ZIP planning, atomic push
src/components/*               AuthGate, Header, pickers, Dropzone, ProgressHud, Toast
```
