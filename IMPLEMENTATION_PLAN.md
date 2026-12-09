# Implementation Plan: News Site (React + Vite + Google Apps Script)

## 0. Instructions for the coding agent

- Work through phases in order. Do not start a phase until the previous phase's **Done when** checks pass.
- Commit after each task using Conventional Commits.
- Use TypeScript in strict mode everywhere. No `any`.
- Use the latest stable versions at scaffold time and commit the lockfile.
- Never commit secrets, script IDs for production, or `.env` files.
- Steps marked **[HUMAN]** need the project owner. Stop, give exact instructions, and wait. Do not fake the result.
- If this plan conflicts with how a platform actually behaves, check the official docs, then report the conflict before changing the design.
- After each phase, update `PROGRESS.md` with what was done, what was verified and what is open.

## 1. Scope

**v1 includes**

- Home page (featured and latest), category pages, article page, search, 404
- Admin area: sign in with Google, list, create, edit, publish, schedule, unpublish
- SEO: per-article meta tags, JSON-LD, sitemap, RSS

**v1 excludes:** comments, reader accounts, paywall, newsletters, view counts, image uploads (images are external HTTPS URLs).

**Assumptions:** low-cost or free hosting, a few editors, fewer than about 5,000 articles, one site language.

## 2. Architecture

```
Reader ──> Cloudflare Pages (static SPA + prerendered article HTML)
               │ fetch JSON
               ▼
        Apps Script web app ──> CacheService ──> Google Sheets
               │
               └─ on publish: call Pages deploy hook ──> rebuild
```

| Layer          | Choice                                                      |
| -------------- | ----------------------------------------------------------- |
| UI             | React, Vite, TypeScript, Tailwind CSS                       |
| Routing / data | React Router, TanStack Query                                |
| Validation     | Zod, schemas shared by both sides                           |
| Article body   | Markdown, rendered with `react-markdown`, raw HTML disabled |
| Backend        | Apps Script, bundled with esbuild, pushed with `clasp`      |
| Tests          | Vitest, Testing Library, Playwright                         |

### Repository layout

```
/
├─ apps/
│  ├─ web/
│  │  ├─ src/{routes,components,features,lib,styles}
│  │  └─ scripts/prerender.ts
│  └─ api/
│     ├─ src/{main.ts,router.ts,handlers,repo,cache.ts,auth.ts}
│     ├─ appsscript.json
│     └─ build.mjs
├─ packages/shared/        # Zod schemas, types, slugify
├─ PROGRESS.md
└─ pnpm-workspace.yaml
```

## 3. Platform constraints (design around these)

1. `ContentService` cannot set custom headers or HTTP status codes. Every response is HTTP 200 with an envelope.
2. Apps Script does not handle CORS preflight. POSTs must send `Content-Type: text/plain;charset=utf-8` with a JSON string body and no custom headers.
3. Request headers are not readable, so the auth token goes in the POST body.
4. Responses redirect to `script.googleusercontent.com`. The client must follow redirects.
5. Cold starts can take seconds. The UI needs skeletons, timeouts and retries.
6. A Sheets cell holds at most 50,000 characters. Limit article bodies to 45,000.
7. A `CacheService` value holds at most 100 KB and lives at most 6 hours. Large values need chunking.
8. `clasp` may not transpile TypeScript, so bundle to one JS file. `doGet`, `doPost` and trigger functions must exist as top-level functions in the output.
9. Execution and concurrency quotas apply. Check the current Apps Script quota page before launch.

## 4. Data model

One spreadsheet. Format all data columns as plain text.

**Articles**

| Column               | Notes                                                |
| -------------------- | ---------------------------------------------------- |
| id                   | UUID                                                 |
| slug                 | unique, lowercase; do not change after first publish |
| title                | max 150 chars                                        |
| summary              | max 300 chars                                        |
| body                 | Markdown, max 45,000 chars                           |
| categorySlug         | references Categories                                |
| tags                 | comma separated                                      |
| coverUrl, coverAlt   | HTTPS URL and alt text                               |
| authorName           |                                                      |
| status               | `draft` or `published`                               |
| featured             | `true` or `false`                                    |
| publishedAt          | ISO 8601 UTC; a future value means scheduled         |
| createdAt, updatedAt | ISO 8601 UTC                                         |
| version              | integer, for edit conflict detection                 |

**Categories:** `slug, name, order`

**Editors:** `email, name, role, active`

An article is public only when `status = published` **and** `publishedAt <= now`.

## 5. API contract

Envelope:

```ts
type ApiResponse<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: {
        code: 'BAD_REQUEST' | 'UNAUTHORIZED' | 'NOT_FOUND' | 'CONFLICT' | 'BUSY' | 'INTERNAL';
        message: string;
      };
    };
```

**Public (GET `?action=`)**

| Action       | Params                              | Returns                             |
| ------------ | ----------------------------------- | ----------------------------------- |
| `health`     |                                     | `{ time }`                          |
| `home`       |                                     | featured, latest, categories        |
| `list`       | `category?, q?, page, pageSize<=30` | summaries (no body), total          |
| `article`    | `slug`                              | full article and up to 4 related    |
| `categories` |                                     | all categories                      |
| `feed`       | `page, pageSize<=50`                | full public articles, for prerender |

**Admin (POST `{ action, idToken, payload }`)**

`admin.list`, `admin.get`, `admin.create`, `admin.update` (requires `version`), `admin.publish`, `admin.unpublish`

## 6. Phases

### Phase 1: Scaffold

1. Create the pnpm workspace and the three packages.
2. Configure TypeScript, ESLint, Prettier and Vitest.
3. Add root scripts: `dev`, `build`, `test`, `lint`, `typecheck`.
4. Add `.env.example` with `VITE_API_URL`, `VITE_GOOGLE_CLIENT_ID`, `VITE_SITE_URL`.

**Done when:** `pnpm install && pnpm lint && pnpm typecheck && pnpm build` succeeds.

### Phase 2: Shared contract and mock API

1. Write Zod schemas for entities, requests and the envelope.
2. Write `slugify` that strips diacritics (including `đ` to `d`), with tests.
3. Build a typed API client with an in-memory mock, selected when `VITE_API_URL` is empty.
4. Add 20 seed articles across 4 categories.

**Done when:** schema and slug tests pass, and the mock satisfies the same schemas as the real API.

### Phase 3: Public frontend (against the mock)

1. Routes: `/`, `/category/:slug`, `/article/:slug`, `/search?q=`, `*`.
2. Components: header, footer, article card, hero, pagination, skeleton, error state with retry.
3. TanStack Query: `staleTime` 5 minutes, at most 2 retries for network errors and `BUSY`, 20 s request timeout.
4. Responsive from 360 px, semantic HTML, keyboard accessible.
5. Fixed image aspect ratios; lazy-load all images except the hero.

**Done when:** component tests cover loading, empty, error and success states, and a Playwright test goes home → category → article.

### Phase 4: Apps Script backend

1. **[HUMAN]** Enable the Apps Script API, run `clasp login`, create the spreadsheet and script project, and provide the IDs.
2. Add an idempotent `setupSheets()` that creates tabs, headers, text formatting and seed data.
3. Repository layer: read each sheet with one `getValues()` call; map columns by header name.
4. Router and handlers; validate all input with Zod; catch all errors and return the envelope.
5. Cache: keys include a data version stored in `ScriptProperties`. Bump it on every write. Chunk values at 30,000 chars. A missing chunk counts as a cache miss. TTL 10 minutes.
6. Bundle with esbuild and verify the global entry points exist.
7. **[HUMAN]** Deploy as web app: execute as owner, access "Anyone". Later releases update the same deployment so the URL stays stable.

**Done when:** handler unit tests pass with mocked Google services; a smoke script calls every public action on the deployed URL and validates the responses; the Phase 3 end-to-end test passes against it. Drafts and future-dated articles never appear.

### Phase 5: Admin and auth

1. **[HUMAN]** Create an OAuth web client ID and register the dev and production origins. Add editor emails to `Editors`.
2. Frontend: Google Identity Services sign-in. Keep the ID token in memory only.
3. Backend: on every admin action, verify the token (Google `tokeninfo` endpoint through `UrlFetchApp`), then check `aud`, `iss`, `exp`, `email_verified` and that the email is an active editor.
4. Admin pages under `/admin`, lazy-loaded: article list, editor with Markdown preview, publish and schedule controls.
5. Writes use `LockService`; return `BUSY` if the lock fails and `CONFLICT` if `version` is stale.
6. Escape cell values beginning with `=`, `+`, `-` or `@` to prevent formula injection.
7. Warn before leaving with unsaved changes, and ask for sign-in again on token expiry without losing the draft.

**Done when:** tests show that a missing, expired, wrong-audience or non-editor token is rejected; a stale update returns `CONFLICT`; publishing is visible on the next public request.

### Phase 6: SEO and prerender

A client-only SPA gives social crawlers no article metadata, so generate HTML at build time.

1. `prerender.ts` pages through `feed` and writes `dist/article/<slug>.html` from the built `index.html`, with title, description, canonical, Open Graph, Twitter card, `NewsArticle` JSON-LD and the article text.
2. Generate `sitemap.xml`, `rss.xml` and `robots.txt` (disallow `/admin`).
3. Update document meta on client-side navigation.
4. Fail the build if the API call fails, so a bad build never replaces a good one.
5. **[HUMAN]** Create the Cloudflare Pages project and a deploy hook; store the hook URL in Script Properties.
6. Backend marks the site "dirty" on publish, unpublish or edit of a public article. A 10-minute trigger calls the hook if dirty or if a scheduled article became due. Check the current build limit of the hosting plan.

**Done when:** `curl` of an article URL shows its title, Open Graph tags and body without running JavaScript; sitemap and RSS validate; unpublished articles disappear after the rebuild.

### Phase 7: Hardening and release

1. Add GitHub Actions for lint, typecheck, test and build.
2. Run Lighthouse on home and article pages. Targets: Performance >= 90, Accessibility >= 95, SEO >= 95.
3. Add structured error logging in Apps Script.
4. Write `README.md`: setup, env vars, deploy, rollback, backup of the spreadsheet.

**Done when:** CI is green, targets are met or gaps are documented, and a clean clone can be set up from the README.

## 7. Risks and upgrade path

| Risk                                    | Mitigation                               | Move on when                                           |
| --------------------------------------- | ---------------------------------------- | ------------------------------------------------------ |
| Slow cold API responses                 | Cache, prerendered articles, skeletons   | Slow loads persist: put an edge cache in front         |
| Concurrency quota during traffic spikes | Edge cache                               | `BUSY` or quota errors recur                           |
| Sheets reads slow down as rows grow     | Cache, keep bodies out of list responses | Uncached reads exceed about 3 s: migrate to a database |

Keep all data access inside `apps/api/src/repo` and the web API client, so the backend can be replaced without rewriting the UI.
