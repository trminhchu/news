# Progress

## Phase 1: Scaffold

### Done

- Configured the pnpm workspace (`pnpm-workspace.yaml`) and root `package.json` with `dev`, `build`, `test`, `lint`, and `typecheck` scripts.
- Created `packages/shared`, `apps/web`, and `apps/api` with strict TypeScript configs (`tsconfig.base.json` and per-package configs), ESLint (`eslint.config.mjs` with `@typescript-eslint/no-explicit-any: error`), Prettier (`.prettierrc`), Vitest (`vitest.config.ts`), `.env.example`, and `.gitignore`.
- Added esbuild bundling (`apps/api/build.mjs`) and top-level `doGet` / `doPost` entry points in `apps/api/src/main.ts`.
- Added `@news/shared` path mappings in `apps/web/tsconfig.json` and `apps/api/tsconfig.json`, plus `google-apps-script` in `apps/api/tsconfig.json` `types`.

### Verified

- Installed workspace dependencies via `pnpm install` (with `@eslint/js`, `globals`, and `typescript-eslint` added to root `devDependencies`).
- Formatted workspace files with Prettier and verified `eslint .`, `tsc --noEmit` across `packages/shared`, `apps/web`, and `apps/api`, `vite build apps/web`, `node apps/api/build.mjs`, and `vitest run --passWithNoTests` all pass.

### Open

- Commit Phase 1 changes with a Conventional Commit message if desired, then proceed to Phase 2 (Shared contract and mock API).

## Phase 2: Shared contract and mock API

### Done

- Implemented Zod schemas for entities (`Category`, `Editor`, `Article`, `ArticleSummary`), requests, and the `ApiResponse<T>` envelope in `packages/shared/src/schemas.ts`.
- Implemented `slugify` with diacritic stripping (including `đ`/`Đ` to `d`) in `packages/shared/src/slugify.ts`.
- Built typed `NewsApiClient` with HTTP and in-memory mock implementations in `packages/shared/src/client.ts`.
- Added 20 seed articles across 4 categories in `packages/shared/src/seed.ts`.
- Fixed TypeScript return type narrowing in `packages/shared/src/client.ts` and exported `SHARED_VERSION` in `packages/shared/src/index.ts`.

### Verified

- `pnpm test`: 14 tests pass across `slugify.test.ts`, `schemas.test.ts`, and `client.test.ts`.
- `pnpm lint`, `pnpm typecheck`, and `pnpm build` all pass.

### Open

- Proceed to Phase 3: Public frontend (against the mock).

## Phase 3: Public frontend (against the mock)

### Done

- Configured TanStack Query (`apps/web/src/lib/queries.ts`) and API wrapper (`apps/web/src/lib/api.ts`) with 5-minute `staleTime`, up to 2 retries on `BUSY` and `INTERNAL` (network) errors, and 20 s request timeout.
- Implemented responsive, semantic, keyboard-accessible public layout and UI components (`Header`, `Footer`, `Layout`, `Hero`, `ArticleCard`, `Pagination`, `Skeleton`, `ErrorState`, `EmptyState`).
- Implemented routes `/`, `/category/:slug`, `/article/:slug` (rendering Markdown with `react-markdown` and `skipHtml`), `/search?q=`, and `*` (`NotFoundPage`).
- Enforced fixed `16/9` image aspect ratios, eager loading on hero/article cover images, and lazy loading on card images.
- Added component tests (`apps/web/src/routes/publicRoutes.test.tsx`) covering loading, empty, error+retry, and success states, plus Playwright E2E test (`apps/web/e2e/public.spec.ts`).

### Verified

- `pnpm test`: 21 tests pass across 4 test files (14 in `packages/shared`, 7 in `apps/web`).
- `pnpm lint`, `pnpm typecheck`, and `pnpm build` all pass.
- `pnpm --filter @news/web run test:e2e`: 1 Playwright E2E test passes (`home` -> `category` -> `article`).

### Open

- Phase 4 Step 1 **[HUMAN]**: Enable the Apps Script API, run `clasp login`, create the spreadsheet and Apps Script project, and provide the Spreadsheet ID and Script ID.

## Phase 4: Apps Script backend

### Done

- Configured `.gitignore` for `.clasp.json` / `apps/*/.clasp.json`, created `apps/api/.clasp.json`, updated `apps/api/appsscript.json` (`runtimeVersion: "V8"`, `webapp` config), and updated `apps/api/build.mjs` (`es2020` target, copies `appsscript.json`, appends and verifies top-level `doGet`, `doPost`, and `setupSheets` functions).
- Implemented chunked `CacheService` + `ScriptProperties` versioning (`DATA_VERSION`) in `apps/api/src/cache.ts` (30,000-char chunks, missing chunk = cache miss, 10-minute TTL).
- Implemented idempotent `setupSheets()` and single-`getValues()` header-mapped repository in `apps/api/src/repo/sheets.ts` and `apps/api/src/repo/newsRepo.ts` (including ISO 8601 normalization for Google Sheets `Date` cells).
- Updated `httpsUrlSchema` in `packages/shared/src/schemas.ts` to use regex validation instead of `new URL()`, which is unavailable in Google Apps Script V8.
- Implemented public handlers (`health`, `home`, `list`, `article`, `categories`, `feed`) and Zod-validated error-envelope router in `apps/api/src/handlers/publicHandlers.ts` and `apps/api/src/router.ts`, wired to `apps/api/src/main.ts`.
- Added unit tests with mocked Google services in `apps/api/src/api.test.ts` and a live smoke script in `apps/api/scripts/smoke.mjs`.
- Pushed and deployed the Web App (`@5`) via `clasp push --force` and `clasp deploy`.

### Verified

- `pnpm test`: 28 tests pass across 5 files (14 in `packages/shared`, 7 in `apps/web`, 7 in `apps/api`).
- `pnpm lint`, `pnpm typecheck`, and `pnpm build` all pass.
- `pnpm --filter @news/api run smoke <deployed-url>`: `health`, `categories`, `home`, `list`, `article`, and `feed` all passed and matched shared schemas (15 public articles; drafts and future-dated articles excluded).
- `VITE_API_URL=<deployed-url> pnpm --filter @news/web build && pnpm --filter @news/web run test:e2e`: Playwright E2E test passed against the live deployed Apps Script API.

### Open

- Phase 5 Step 1 **[HUMAN]**: Create a Google OAuth Web Client ID, register the dev (`http://localhost:5173` / `http://127.0.0.1:4173`) and production origins, and add editor email(s) to the `Editors` sheet (`email, name, role, active`).

## Phase 5: Admin and auth

### Done

- Implemented backend Google ID token verification (`apps/api/src/auth.ts`) via Google `tokeninfo` (`UrlFetchApp`), checking `aud`, `iss`, `exp`, `email_verified`, and active editor membership in the `Editors` sheet.
- Implemented `LockService` write locking (`BUSY` on lock failure), optimistic `version` conflict checks (`CONFLICT` on stale update/publish/unpublish), `DATA_VERSION` cache bumping on writes, and formula-injection escaping (`=`, `+`, `-`, `@`) in `apps/api/src/repo/sheets.ts` and `apps/api/src/repo/newsRepo.ts`.
- Implemented `admin.list`, `admin.get`, `admin.create`, `admin.update`, `admin.publish`, and `admin.unpublish` in `apps/api/src/handlers/adminHandlers.ts` and wired `handlePostRequest` in `apps/api/src/router.ts`.
- Added lazy-loaded `/admin/*` UI (`apps/web/src/features/admin/AdminApp.tsx`, `AdminAuthContext.tsx`, `AdminListPage.tsx`, `AdminEditorPage.tsx`) with Google Identity Services sign-in, in-memory-only ID token, live Markdown preview, publish/schedule/unpublish controls, unsaved-changes guard, and token-expiry re-auth without losing the draft.
- Added backend auth/conflict/publish tests (`apps/api/src/admin.test.ts`) and frontend admin tests (`apps/web/src/features/admin/AdminApp.test.tsx`).

### Verified

- `pnpm test`: 35 tests pass across 7 files (14 in `packages/shared`, 12 in `apps/api`, 9 in `apps/web`).
- `pnpm lint`, `pnpm typecheck`, and `pnpm build` all pass (`AdminApp` code-split into its own chunk).

### Open

- Set `GOOGLE_CLIENT_ID` in Apps Script **Project Settings → Script Properties** to your OAuth Client ID so live admin POST requests verify against it.
- Proceed to Phase 6: SEO and prerender.

## Phase 6: SEO and prerender

### Done

- Added `useDocumentMeta` (`apps/web/src/lib/meta.ts`) and wired it into `HomePage`, `CategoryPage`, `ArticlePage`, `SearchPage`, and `NotFoundPage` to update title, description, canonical link, Open Graph, and Twitter tags on client-side navigation.
- Implemented `apps/web/scripts/prerender.ts` (wired into `apps/web` `build` script) to page through `feed` and generate `dist/article/<slug>.html` (with title, description, canonical, Open Graph, Twitter card, `NewsArticle` JSON-LD, and article text), `dist/sitemap.xml`, `dist/rss.xml`, and `dist/robots.txt` (`Disallow: /admin`). Fails the build if the API call fails.
- Implemented site dirty-flag tracking and `triggerDeployIfNeeded` (`checkScheduledRebuild` top-level function) in `apps/api/src/deployHook.ts` and `apps/api/src/handlers/adminHandlers.ts`.
- Added unit tests in `apps/web/scripts/prerender.test.ts` and `apps/api/src/deployHook.test.ts`.

### Verified

- `pnpm build`: built all packages and prerendered 15 articles, `sitemap.xml`, `rss.xml`, and `robots.txt`.
- `pnpm test`: 40 tests pass across 9 files.
- `pnpm lint` and `pnpm typecheck`: passed.

### Open

- Phase 6 Step 5 **[HUMAN]**: Create the Cloudflare Pages project and a deploy hook, store the hook URL in Apps Script `ScriptProperties` as `DEPLOY_HOOK_URL`, and add a 10-minute time-driven trigger for `checkScheduledRebuild`.
- Proceed to Phase 7: Hardening and release.

## Phase 7: Hardening and release

### Done

- Added structured JSON error logging (`apps/api/src/logger.ts`) wired into `apps/api/src/router.ts` and `apps/api/src/deployHook.ts` (never logging `idToken`), with unit tests in `apps/api/src/logger.test.ts`.
- Added GitHub Actions CI workflow (`.github/workflows/ci.yml`) running `lint`, `typecheck`, `test`, `build`, and Playwright E2E.
- Ran Lighthouse audits on home (`/`) and prerendered article (`/article/regional-grid-interconnect-corridor-expands.html`) pages.
- Wrote `README.md` covering clean-clone setup, environment variables, deployment, rollback, and spreadsheet backup.

### Verified

- Lighthouse (headless Chromium against `vite preview` of `apps/web/dist`):
  - Home (`/`): Performance `97`, Accessibility `100`, SEO `100`.
  - Article (`/article/regional-grid-interconnect-corridor-expands.html`): Performance `100`, Accessibility `100`, SEO `100`.
- `pnpm test`, `pnpm lint`, `pnpm typecheck`, and `pnpm build` all pass.

### Open

- Remaining **[HUMAN]** production setup from Phase 6 Step 5: create Cloudflare Pages project + deploy hook, set `GOOGLE_CLIENT_ID` and `DEPLOY_HOOK_URL` in Apps Script `ScriptProperties`, and add the 10-minute trigger for `checkScheduledRebuild`. Also push the updated Apps Script bundle (`clasp push --force` + `clasp deploy`) to include `logger.ts`.
