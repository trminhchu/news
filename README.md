# News Site (React + Vite + Google Apps Script)

A low-cost news publishing site backed by Google Sheets and Google Apps Script, with a static React + Vite frontend and build-time prerendered article pages, sitemap, and RSS feed for Cloudflare Pages.

## Repository Layout

- `packages/shared` — Zod schemas, TypeScript types, `slugify`, seed data, and typed `NewsApiClient` (with in-memory mock when `VITE_API_URL` is empty)
- `apps/web` — React + Vite + Tailwind CSS frontend, lazy-loaded `/admin` editor, Playwright E2E tests, and `scripts/prerender.ts`
- `apps/api` — Google Apps Script backend bundled with esbuild (`dist/main.js`) and deployed with `clasp`

## Prerequisites

- Node.js 22+
- `pnpm` 9.x (`corepack enable`)
- A Google account (for Apps Script + Sheets + OAuth Web Client ID)
- A Cloudflare Pages project (for static hosting and deploy hook)

## Local Setup (Clean Clone)

1. Install dependencies:

   ```bash
   pnpm install
   ```

2. Copy `.env.example` to `.env` (optional for mock mode; required for live API/OAuth):

   ```bash
   cp .env.example .env
   ```

3. Run checks and start the dev server (uses the in-memory mock API when `VITE_API_URL` is empty):

   ```bash
   pnpm lint
   pnpm typecheck
   pnpm test
   pnpm build
   pnpm dev
   ```

4. Run end-to-end tests:

   ```bash
   pnpm exec playwright install chromium
   pnpm --filter @news/web run test:e2e
   ```

## Environment Variables

### Frontend (`apps/web` / `.env` / Cloudflare Pages)

| Variable | Description |
| --- | --- |
| `VITE_API_URL` | Deployed Apps Script Web App URL (`https://script.google.com/macros/s/.../exec`). Leave empty in local dev to use the in-memory mock API. |
| `VITE_GOOGLE_CLIENT_ID` | Google OAuth 2.0 Web Client ID for `/admin` sign-in. |
| `VITE_SITE_URL` | Public canonical site origin (e.g. `https://news.example.com`), used for canonical links, `sitemap.xml`, `rss.xml`, and `robots.txt`. |

### Backend (Apps Script → Project Settings → Script Properties)

| Property | Description |
| --- | --- |
| `SPREADSHEET_ID` | Google Spreadsheet ID (required if the Apps Script project is standalone). |
| `GOOGLE_CLIENT_ID` | Google OAuth 2.0 Web Client ID used to verify `aud` on admin ID tokens. |
| `SESSION_JWT_SECRET` | Shared high-entropy secret (set in both Apps Script Script Properties and Cloudflare Pages env) used to sign and verify admin HS256 session JWTs. |
| `SESSION_TTL_SECONDS` | Optional admin session lifetime in seconds (defaults to `604800` / 7 days). |
| `DEPLOY_HOOK_URL` | Cloudflare Pages deploy hook URL triggered on publish/unpublish/public edits or due scheduled articles. |

## Backend Setup & Deployment (`apps/api`)

1. Enable the Apps Script API at `https://script.google.com/home/usersettings` and authenticate `clasp`:

   ```bash
   pnpm dlx @google/clasp login
   ```

2. Create `apps/api/.clasp.json` (gitignored):

   ```json
   {
     "scriptId": "<YOUR_SCRIPT_ID>",
     "rootDir": "dist"
   }
   ```

3. Build and push to Apps Script:

   ```bash
   pnpm --filter @news/shared build
   pnpm --filter @news/api build
   cd apps/api && pnpm dlx @google/clasp push --force
   ```

4. In the Apps Script editor:
   - Set `SPREADSHEET_ID` and `GOOGLE_CLIENT_ID` in **Project Settings → Script Properties**.
   - Run `setupSheets` once to create and format (`@` plain text) the `Categories`, `Articles`, and `Editors` tabs and seed initial data.
   - Add authorized editor emails (`email, name, role, active`) to the `Editors` tab.
   - Deploy as a **Web app** (**Execute as**: Me, **Who has access**: Anyone).
   - Add a 10-minute time-driven trigger for `checkScheduledRebuild` (after setting `DEPLOY_HOOK_URL`).

5. Verify the deployed API with the smoke script:

   ```bash
   pnpm --filter @news/api run smoke <DEPLOYED_WEB_APP_URL>
   ```

## Frontend Deployment (Cloudflare Pages)

- **Build command**:

  ```bash
  pnpm install --frozen-lockfile && pnpm --filter @news/shared build && pnpm --filter @news/web build
  ```

- **Build output directory**: `apps/web/dist`
- `apps/web` `build` runs `vite build` followed by `node scripts/prerender.ts`, which generates `dist/article/<slug>.html`, `dist/sitemap.xml`, `dist/rss.xml`, and `dist/robots.txt`, and fails the build if the API request fails.

## Rollback

- **Frontend (Cloudflare Pages)**: In the Cloudflare Pages dashboard under **Deployments**, select the previous known-good deployment and click **Rollback to this deployment**.
- **Backend (Apps Script)**: Update the existing Web App deployment to an earlier version (`clasp deployments` to list versions, then `clasp deploy -i <DEPLOYMENT_ID> -V <VERSION_NUMBER>` or via **Deploy → Manage deployments** in the Apps Script editor).

## Spreadsheet Backup

- **Manual / Scheduled Backup**: In Google Sheets, use **File → Make a copy** (or **File → Download → Comma Separated Values (.csv)** / **.xlsx**) to archive snapshots of the `Articles`, `Categories`, and `Editors` tabs.
- **Version History**: Google Sheets retains built-in **File → Version history → See version history** to restore prior sheet states.
- **API Feed Snapshot**: `GET ?action=feed&page=1&pageSize=50` exports full public articles as JSON.
