import { describe, expect, it } from 'vitest';
import { articleDataSchema, articleSchema, SEED_ARTICLES } from '@news/shared';
import { GOOGLE_CLIENT_ID_PROPERTY, type HttpFetcher } from './auth.js';
import type { CacheStore, PropertyStore } from './cache.js';
import { handleGetRequest, handlePostRequest } from './router.js';
import {
  ARTICLES_SHEET,
  EDITORS_SHEET,
  escapeFormulaCell,
  setupSheets,
  type LockLike,
  type SheetLike,
  type SpreadsheetLike,
} from './repo/sheets.js';

function createMemoryCache(): CacheStore {
  const raw = new Map<string, string>();
  return {
    get: (key) => raw.get(key) ?? null,
    getAll: (keys) => {
      const out: Record<string, string> = {};
      for (const key of keys) {
        const val = raw.get(key);
        if (val !== undefined) out[key] = val;
      }
      return out;
    },
    putAll: (values) => {
      for (const [k, v] of Object.entries(values)) raw.set(k, v);
    },
  };
}

function createMemoryProperties(initial: Record<string, string> = {}): PropertyStore {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getProperty: (key) => map.get(key) ?? null,
    setProperty: (key, value) => {
      map.set(key, value);
    },
  };
}

class MemorySheet implements SheetLike {
  rows: string[][] = [];

  getLastRow(): number {
    return this.rows.length;
  }

  getMaxRows(): number {
    return Math.max(this.rows.length, 100);
  }

  getDataRange() {
    return {
      getValues: () => this.rows.map((r) => [...r]),
    };
  }

  getRange(row: number, column: number, numRows: number, numColumns: number) {
    return {
      setValues: (values: unknown[][]) => {
        for (let r = 0; r < numRows; r += 1) {
          const targetRowIdx = row - 1 + r;
          while (this.rows.length <= targetRowIdx) {
            this.rows.push([]);
          }
          const targetRow = this.rows[targetRowIdx]!;
          const srcRow = values[r] ?? [];
          for (let c = 0; c < numColumns; c += 1) {
            targetRow[column - 1 + c] = String(srcRow[c] ?? '');
          }
        }
      },
      setNumberFormat: () => undefined,
    };
  }
}

class MemorySpreadsheet implements SpreadsheetLike {
  sheets = new Map<string, MemorySheet>();

  getSheetByName(name: string): SheetLike | null {
    return this.sheets.get(name) ?? null;
  }

  insertSheet(name: string): SheetLike {
    const sheet = new MemorySheet();
    this.sheets.set(name, sheet);
    return sheet;
  }
}

function createLock(acquired = true): LockLike {
  return {
    tryLock: () => acquired,
    releaseLock: () => undefined,
  };
}

function createMockFetcher(payload: unknown, status = 200): HttpFetcher {
  return {
    fetch: () => ({
      getResponseCode: () => status,
      getContentText: () => JSON.stringify(payload),
    }),
  };
}

const CLIENT_ID = 'test-client.apps.googleusercontent.com';
const NOW_MS = Date.parse('2026-12-09T12:00:00.000Z');
const VALID_EXP = String(Math.floor((NOW_MS + 3600_000) / 1000));

function setupAdminEnv(overrides?: {
  tokenInfo?: unknown;
  tokenStatus?: number;
  lockAcquired?: boolean;
}) {
  const spreadsheet = new MemorySpreadsheet();
  const properties = createMemoryProperties({
    [GOOGLE_CLIENT_ID_PROPERTY]: CLIENT_ID,
  });
  const cache = createMemoryCache();

  setupSheets({ spreadsheet, properties });

  const editorsSheet = spreadsheet.sheets.get(EDITORS_SHEET)!;
  editorsSheet.getRange(2, 1, 2, 4).setValues([
    ['editor@example.com', 'Active Editor', 'admin', 'true'],
    ['inactive@example.com', 'Inactive Editor', 'editor', 'false'],
  ]);

  const httpFetcher = createMockFetcher(
    overrides?.tokenInfo ?? {
      aud: CLIENT_ID,
      iss: 'https://accounts.google.com',
      exp: VALID_EXP,
      email: 'editor@example.com',
      email_verified: 'true',
    },
    overrides?.tokenStatus ?? 200,
  );

  return {
    spreadsheet,
    properties,
    cache,
    httpFetcher,
    lock: createLock(overrides?.lockAcquired ?? true),
    now: () => NOW_MS,
  };
}

describe('admin auth and verification', () => {
  it('rejects missing, expired, wrong-audience, and non-editor tokens', () => {
    const missingEnv = setupAdminEnv();
    const missingRes = handlePostRequest(
      JSON.stringify({ action: 'admin.list', idToken: '', payload: {} }),
      missingEnv,
    );
    expect(missingRes.ok).toBe(false);

    const expiredEnv = setupAdminEnv({
      tokenInfo: {
        aud: CLIENT_ID,
        iss: 'https://accounts.google.com',
        exp: String(Math.floor((NOW_MS - 60_000) / 1000)),
        email: 'editor@example.com',
        email_verified: 'true',
      },
    });
    const expiredRes = handlePostRequest(
      JSON.stringify({ action: 'admin.list', idToken: 'tok', payload: {} }),
      expiredEnv,
    );
    expect(expiredRes).toEqual({
      ok: false,
      error: { code: 'UNAUTHORIZED', message: 'Google ID token has expired' },
    });

    const wrongAudEnv = setupAdminEnv({
      tokenInfo: {
        aud: 'other-client.apps.googleusercontent.com',
        iss: 'https://accounts.google.com',
        exp: VALID_EXP,
        email: 'editor@example.com',
        email_verified: 'true',
      },
    });
    const wrongAudRes = handlePostRequest(
      JSON.stringify({ action: 'admin.list', idToken: 'tok', payload: {} }),
      wrongAudEnv,
    );
    expect(wrongAudRes).toEqual({
      ok: false,
      error: { code: 'UNAUTHORIZED', message: 'Token audience mismatch' },
    });

    const nonEditorEnv = setupAdminEnv({
      tokenInfo: {
        aud: CLIENT_ID,
        iss: 'https://accounts.google.com',
        exp: VALID_EXP,
        email: 'stranger@example.com',
        email_verified: 'true',
      },
    });
    const nonEditorRes = handlePostRequest(
      JSON.stringify({ action: 'admin.list', idToken: 'tok', payload: {} }),
      nonEditorEnv,
    );
    expect(nonEditorRes).toEqual({
      ok: false,
      error: { code: 'UNAUTHORIZED', message: 'Account is not an active editor' },
    });

    const inactiveEditorEnv = setupAdminEnv({
      tokenInfo: {
        aud: CLIENT_ID,
        iss: 'https://accounts.google.com',
        exp: VALID_EXP,
        email: 'inactive@example.com',
        email_verified: 'true',
      },
    });
    const inactiveRes = handlePostRequest(
      JSON.stringify({ action: 'admin.list', idToken: 'tok', payload: {} }),
      inactiveEditorEnv,
    );
    expect(inactiveRes).toEqual({
      ok: false,
      error: { code: 'UNAUTHORIZED', message: 'Account is not an active editor' },
    });
  });
});

describe('admin mutations, conflicts, locks, and formula escaping', () => {
  it('escapes formula prefixes =, +, -, @', () => {
    expect(escapeFormulaCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(escapeFormulaCell('+1234')).toBe("'+1234");
    expect(escapeFormulaCell('-cmd')).toBe("'-cmd");
    expect(escapeFormulaCell('@user')).toBe("'@user");
    expect(escapeFormulaCell('Normal title')).toBe('Normal title');
  });

  it('returns BUSY when lock acquisition fails', () => {
    const deps = setupAdminEnv({ lockAcquired: false });
    const res = handlePostRequest(
      JSON.stringify({
        action: 'admin.create',
        idToken: 'valid-token',
        payload: {
          title: 'Locked Test',
          summary: 'Testing lock busy',
          body: 'Article body text',
          categorySlug: 'technology',
          tags: ['test'],
          coverUrl: 'https://images.example.com/test.jpg',
          coverAlt: 'Test cover',
          authorName: 'Editor',
          status: 'draft',
          featured: false,
          publishedAt: '2026-12-09T12:00:00.000Z',
        },
      }),
      deps,
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('BUSY');
    }
  });

  it('returns CONFLICT on stale version update', () => {
    const deps = setupAdminEnv();
    const first = SEED_ARTICLES[0]!;

    const firstUpdate = handlePostRequest(
      JSON.stringify({
        action: 'admin.update',
        idToken: 'valid-token',
        payload: { id: first.id, version: first.version, title: 'Updated Title v2' },
      }),
      deps,
    );
    expect(firstUpdate.ok).toBe(true);

    const staleUpdate = handlePostRequest(
      JSON.stringify({
        action: 'admin.update',
        idToken: 'valid-token',
        payload: { id: first.id, version: first.version, title: 'Stale Title' },
      }),
      deps,
    );
    expect(staleUpdate.ok).toBe(false);
    if (!staleUpdate.ok) {
      expect(staleUpdate.error.code).toBe('CONFLICT');
    }
  });

  it('makes a newly published draft immediately visible on the next public request', () => {
    const deps = setupAdminEnv();

    // Warm public cache before creating/publishing draft
    const initialHome = handleGetRequest({ action: 'home' }, deps);
    expect(initialHome.ok).toBe(true);

    const createRes = handlePostRequest(
      JSON.stringify({
        action: 'admin.create',
        idToken: 'valid-token',
        payload: {
          title: 'Breaking Draft Story',
          summary: 'Draft summary ready for publish',
          body: 'Full story content in Markdown.',
          categorySlug: 'technology',
          tags: ['breaking'],
          coverUrl: 'https://images.example.com/breaking.jpg',
          coverAlt: 'Breaking cover',
          authorName: 'Editor',
          status: 'draft',
          featured: true,
          publishedAt: '2026-12-09T12:00:00.000Z',
        },
      }),
      deps,
    );
    expect(createRes.ok).toBe(true);
    if (!createRes.ok) return;
    const created = articleSchema.parse(createRes.data);

    // Still a draft -> NOT_FOUND publicly
    const beforePublish = handleGetRequest({ action: 'article', slug: created.slug }, deps);
    expect(beforePublish.ok).toBe(false);

    // Publish it
    const publishRes = handlePostRequest(
      JSON.stringify({
        action: 'admin.publish',
        idToken: 'valid-token',
        payload: { id: created.id, version: created.version },
      }),
      deps,
    );
    expect(publishRes.ok).toBe(true);

    // Immediately visible on next public request
    const afterPublish = handleGetRequest({ action: 'article', slug: created.slug }, deps);
    expect(afterPublish.ok).toBe(true);

    // Sheet has the new row
    const articlesSheet = deps.spreadsheet.sheets.get(ARTICLES_SHEET)!;
    expect(articlesSheet.getLastRow()).toBe(SEED_ARTICLES.length + 2);
  });

  it('supports optional cover image and source attribution fields', () => {
    const deps = setupAdminEnv();

    const createRes = handlePostRequest(
      JSON.stringify({
        action: 'admin.create',
        idToken: 'valid-token',
        payload: {
          title: 'Cross-Posted Engineering Note',
          summary: 'Summary of a post syndicated from another site.',
          body: 'Detailed engineering notes.',
          categorySlug: 'technology',
          tags: ['engineering'],
          authorName: 'Editor',
          sourceName: 'Engineering Blog',
          sourceUrl: 'https://engineering.example.com/post-1',
          status: 'published',
          featured: false,
          publishedAt: '2026-12-09T12:00:00.000Z',
        },
      }),
      deps,
    );
    expect(createRes.ok).toBe(true);
    if (!createRes.ok) return;
    const created = articleSchema.parse(createRes.data);
    expect(created.coverUrl).toBe('');
    expect(created.coverAlt).toBe('');
    expect(created.sourceName).toBe('Engineering Blog');
    expect(created.sourceUrl).toBe('https://engineering.example.com/post-1');

    const updateRes = handlePostRequest(
      JSON.stringify({
        action: 'admin.update',
        idToken: 'valid-token',
        payload: {
          id: created.id,
          version: created.version,
          title: 'Cross-Posted Engineering Note (Updated)',
        },
      }),
      deps,
    );
    expect(updateRes.ok).toBe(true);
    if (!updateRes.ok) return;
    const updated = articleSchema.parse(updateRes.data);
    expect(updated.sourceName).toBe('Engineering Blog');
    expect(updated.sourceUrl).toBe('https://engineering.example.com/post-1');
  });

  it('persists valid YouTube and X embedUrl values, defaults to empty string, and preserves on update', () => {
    const deps = setupAdminEnv();

    // Omitted embedUrl defaults to ''
    const defaultRes = handlePostRequest(
      JSON.stringify({
        action: 'admin.create',
        idToken: 'valid-token',
        payload: {
          title: 'No Embed Article',
          summary: 'Summary without embed URL.',
          body: 'Body content.',
          categorySlug: 'technology',
          tags: ['news'],
          authorName: 'Editor',
          status: 'published',
          featured: false,
          publishedAt: '2026-12-09T12:00:00.000Z',
        },
      }),
      deps,
    );
    expect(defaultRes.ok).toBe(true);
    if (!defaultRes.ok) return;
    const defaultCreated = articleSchema.parse(defaultRes.data);
    expect(defaultCreated.embedUrl).toBe('');

    // Valid YouTube embedUrl on create
    const youtubeUrl = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
    const createRes = handlePostRequest(
      JSON.stringify({
        action: 'admin.create',
        idToken: 'valid-token',
        payload: {
          title: 'Video Embed Story',
          summary: 'Summary with YouTube embed.',
          body: 'Body with video context.',
          categorySlug: 'technology',
          tags: ['video'],
          embedUrl: youtubeUrl,
          authorName: 'Editor',
          status: 'published',
          featured: false,
          publishedAt: '2026-12-09T12:00:00.000Z',
        },
      }),
      deps,
    );
    expect(createRes.ok).toBe(true);
    if (!createRes.ok) return;
    const created = articleSchema.parse(createRes.data);
    expect(created.embedUrl).toBe(youtubeUrl);

    // Verify persisted in public GET response
    const fetched = handleGetRequest({ action: 'article', slug: created.slug }, deps);
    expect(fetched.ok).toBe(true);
    if (fetched.ok) {
      expect(articleDataSchema.parse(fetched.data).article.embedUrl).toBe(youtubeUrl);
    }

    // Preserves embedUrl when omitted on update
    const preserveRes = handlePostRequest(
      JSON.stringify({
        action: 'admin.update',
        idToken: 'valid-token',
        payload: {
          id: created.id,
          version: created.version,
          title: 'Video Embed Story (Edited)',
        },
      }),
      deps,
    );
    expect(preserveRes.ok).toBe(true);
    if (!preserveRes.ok) return;
    const preserved = articleSchema.parse(preserveRes.data);
    expect(preserved.embedUrl).toBe(youtubeUrl);

    // Updates embedUrl to valid X post URL
    const xUrl = 'https://x.com/OpenAI/status/1234567890123456789';
    const updateEmbedRes = handlePostRequest(
      JSON.stringify({
        action: 'admin.update',
        idToken: 'valid-token',
        payload: {
          id: preserved.id,
          version: preserved.version,
          embedUrl: xUrl,
        },
      }),
      deps,
    );
    expect(updateEmbedRes.ok).toBe(true);
    if (!updateEmbedRes.ok) return;
    const updatedEmbed = articleSchema.parse(updateEmbedRes.data);
    expect(updatedEmbed.embedUrl).toBe(xUrl);
  });

  it('rejects invalid embedUrl on admin.create with BAD_REQUEST', () => {
    const deps = setupAdminEnv();
    const invalidUrls = [
      'http://youtube.com/watch?v=dQw4w9WgXcQ',
      'https://example.com/video',
    ];

    for (const embedUrl of invalidUrls) {
      const res = handlePostRequest(
        JSON.stringify({
          action: 'admin.create',
          idToken: 'valid-token',
          payload: {
            title: 'Invalid Embed Story',
            summary: 'Summary with invalid embed URL.',
            body: 'Body content.',
            categorySlug: 'technology',
            tags: ['test'],
            embedUrl,
            authorName: 'Editor',
            status: 'draft',
            featured: false,
            publishedAt: '2026-12-09T12:00:00.000Z',
          },
        }),
        deps,
      );
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('BAD_REQUEST');
      }
    }
  });
});
