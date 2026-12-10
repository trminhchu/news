# Agent Context: News Site

Use this file as the starting context when implementing new features in this repository.

## 1. Architecture & Workspace Layout

Monorepo managed with `pnpm` (`pnpm-workspace.yaml`):

- `packages/shared` (`@news/shared`): Zod schemas, TypeScript types, `slugify`, seed data, and typed `NewsApiClient` (with both HTTP and in-memory mock implementations, selected when `VITE_API_URL` is empty).
- `apps/web` (`@news/web`): React 19 + Vite 6 + Tailwind CSS v4 + React Router v7 + TanStack Query v5. Includes build-time prerendering (`scripts/prerender.ts`) and Playwright E2E tests (`e2e/`).
- `apps/api` (`@news/api`): Google Apps Script backend bundled into a single IIFE (`dist/main.js`) with `esbuild` (`build.mjs`) and deployed with `clasp`.

## 2. Standard Feature Workflow

When adding a new feature across the stack:

1. **Contract first (`packages/shared`)**:
   - Add/update Zod schemas and types in `packages/shared/src/schemas.ts`.
   - Update `NewsApiClient` (both HTTP and in-memory mock) in `packages/shared/src/client.ts`.
   - Run `pnpm --filter @news/shared build` after changing `packages/shared` so `apps/api` and `apps/web` pick up updated `dist/` exports during tests.
2. **Backend (`apps/api`)**:
   - Keep Sheets access inside `apps/api/src/repo/` (`sheets.ts`, `newsRepo.ts`).
   - Add public GET actions in `apps/api/src/handlers/publicHandlers.ts` and admin POST actions in `apps/api/src/handlers/adminHandlers.ts`.
   - Wire routing in `apps/api/src/router.ts` (all errors are caught, logged via `logStructuredError`, and returned as `{ ok: false, error: { code, message } }`).
   - Add unit tests with mocked `SpreadsheetLike`, `CacheStore`, `PropertyStore`, `LockLike`, and `HttpFetcher` (see `apps/api/src/api.test.ts` and `apps/api/src/admin.test.ts`).
3. **Frontend (`apps/web`)**:
   - Use `defaultApiClient` / `unwrapApiResponse` (`apps/web/src/lib/api.ts`) and TanStack Query hooks (`apps/web/src/lib/queries.ts`).
   - Update document meta via `useDocumentMeta` (`apps/web/src/lib/meta.ts`) on public routes.
   - Add Vitest + Testing Library component tests (`// @vitest-environment jsdom`) and Playwright E2E coverage if adding user flows.

## 3. Critical Platform Constraints (Do Not Violate)

### Google Apps Script (`apps/api` & shared code run on GAS)

- **No `URL` global in Apps Script V8**: Never use `z.string().url()` or `new URL(...)` in `packages/shared` or `apps/api`. Use regex validation (see `HTTPS_URL_REGEX` in `packages/shared/src/schemas.ts`).
- **esbuild target `es2020`**: Keep `target: 'es2020'` in `apps/api/build.mjs`. Apps Script's parser rejects ES2022 class field declarations.
- **Top-level entry points**: Any function invoked by Apps Script (`doGet`, `doPost`, `setupSheets`, `checkScheduledRebuild`, or new triggers) must be exported from `apps/api/src/main.ts` **and** added to `footerBanner` + `REQUIRED_ENTRY_POINTS` in `apps/api/build.mjs`.
- **Manifest**: `apps/api/appsscript.json` uses `"runtimeVersion": "V8"` (not `runtimeVersioning`).
- **CORS & Auth**: `ContentService` always returns HTTP 200 JSON. POST requests must send `Content-Type: text/plain;charset=utf-8` with `{ action, idToken, payload }`. Never log `idToken` in `logger.ts`.
- **Google Sheets**:
  - Read each sheet with one `getDataRange().getValues()` call and map columns by header name.
  - Format columns as plain text (`@`), normalize `Date`-like objects via `cellToString` (duck-typing `.toISOString()`), and escape `=`, `+`, `-`, `@` prefixes via `escapeFormulaCell`.
  - Wrap writes in `withScriptLock` (`LockService`), enforce optimistic `version` checks (`CONFLICT`), and call `bumpDataVersion` on every write.
  - Mark the site dirty via `markSiteDirty` when a public article is created, edited, published, or unpublished.
- **CacheService**: Always use `getCachedJson` / `setCachedJson` (`apps/api/src/cache.ts`), which chunks at `30,000` chars, treats missing chunks as cache misses, and keys by `DATA_VERSION`.

### Frontend (`apps/web`)

- **Strict TypeScript**: `@typescript-eslint/no-explicit-any` is an error (`eslint.config.mjs`).
- **Query defaults**: `staleTime` 5 minutes, max 2 retries for `BUSY` and `INTERNAL` (network) errors, 20 s timeout (`apps/web/src/lib/api.ts`, `queries.ts`).
- **Markdown**: Render with `react-markdown` and `skipHtml` (raw HTML disabled).
- **Images**: Fixed `16/9` aspect ratios; `loading="lazy"` on cards, `loading="eager"` on hero and article cover.
- **Admin (`/admin/*`)**: Lazy-loaded via `React.lazy` in `apps/web/src/App.tsx`. Admin login exchanges a Google ID token (`admin.login`) for an HS256 JWT stored in an `HttpOnly; Secure; SameSite=Lax` cookie (`admin_session`) by the `/api` Cloudflare Pages proxy (`apps/web/functions/api.ts`), and restores the session across reloads via `admin.session`. Preserve unsaved drafts on `UNAUTHORIZED` token expiry and warn before leaving with unsaved changes.
- **Prerender**: `apps/web` `build` runs `vite build && node scripts/prerender.ts` to output `dist/article/<slug>.html`, `dist/sitemap.xml`, `dist/rss.xml`, and `dist/robots.txt`, and fails the build if the API call fails.

## 4. Commands & Verification

```bash
pnpm lint                                  # ESLint across workspace
pnpm typecheck                             # tsc --noEmit across all packages
pnpm test                                  # Vitest unit & component tests (excludes e2e/)
pnpm build                                 # Build shared, api bundle, web + prerender
pnpm --filter @news/web run test:e2e       # Playwright E2E (requires Chromium)
pnpm --filter @news/api run smoke <URL>    # Smoke-test deployed Apps Script Web App
```

- If installing packages with `pnpm`, pass `--store-dir .pnpm-store` if `node_modules` was linked from the repo-local `.pnpm-store`.
- To deploy `apps/api` updates without changing the Web App URL:

  ```bash
  pnpm --filter @news/api build
  cd apps/api && pnpm dlx @google/clasp push --force
  pnpm dlx @google/clasp deploy -i <DEPLOYMENT_ID> -d "<description>"
  ```

- **Never commit** `.env`, `.clasp.json`, `apps/*/.clasp.json`, or production Script/Spreadsheet/OAuth IDs.
