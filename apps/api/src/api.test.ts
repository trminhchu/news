import { describe, expect, it, vi } from 'vitest';
import {
  articleDataSchema,
  categoriesDataSchema,
  feedDataSchema,
  healthDataSchema,
  homeDataSchema,
  isPublicArticle,
  listDataSchema,
  SEED_ARTICLES,
  SEED_CATEGORIES,
  type Article,
} from '@news/shared';
import {
  bumpDataVersion,
  CHUNK_SIZE,
  getCachedJson,
  setCachedJson,
  type CacheStore,
  type PropertyStore,
} from './cache.js';
import { handleGetRequest } from './router.js';
import {
  ARTICLE_HEADERS,
  ARTICLES_SHEET,
  articleToRow,
  CATEGORIES_SHEET,
  EDITORS_SHEET,
  setupSheets,
  type SheetLike,
  type SpreadsheetLike,
} from './repo/sheets.js';

function createMemoryCache(): { store: CacheStore; raw: Map<string, string> } {
  const raw = new Map<string, string>();
  return {
    raw,
    store: {
      get(key) {
        return raw.get(key) ?? null;
      },
      getAll(keys) {
        const result: Record<string, string> = {};
        for (const key of keys) {
          const val = raw.get(key);
          if (val !== undefined) {
            result[key] = val;
          }
        }
        return result;
      },
      putAll(values) {
        for (const [key, value] of Object.entries(values)) {
          raw.set(key, value);
        }
      },
    },
  };
}

function createMemoryProperties(initial: Record<string, string> = {}): PropertyStore {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getProperty(key) {
      return map.get(key) ?? null;
    },
    setProperty(key, value) {
      map.set(key, value);
    },
  };
}

class MemorySheet implements SheetLike {
  rows: string[][] = [];
  lastNumberFormat: string | null = null;
  getValuesCalls = 0;

  getLastRow(): number {
    return this.rows.length;
  }

  getMaxRows(): number {
    return Math.max(this.rows.length, 100);
  }

  getDataRange() {
    return {
      getValues: () => {
        this.getValuesCalls += 1;
        return this.rows.map((r) => [...r]);
      },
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
      setNumberFormat: (numberFormat: string) => {
        this.lastNumberFormat = numberFormat;
      },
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

describe('chunked cache', () => {
  it('splits payloads larger than 30,000 chars and reassembles them', () => {
    const { store, raw } = createMemoryCache();
    const properties = createMemoryProperties();
    const largeText = 'x'.repeat(CHUNK_SIZE * 2 + 500);

    setCachedJson('large', { text: largeText }, 600, { cache: store, properties });

    expect(raw.has('r4:v1:large:0')).toBe(true);
    expect(raw.has('r4:v1:large:1')).toBe(true);
    expect(raw.has('r4:v1:large:2')).toBe(true);

    const restored = getCachedJson<{ text: string }>('large', { cache: store, properties });
    expect(restored?.text).toBe(largeText);
  });

  it('treats a missing chunk as a cache miss and invalidates on version bump', () => {
    const { store, raw } = createMemoryCache();
    const properties = createMemoryProperties();
    const largeText = 'y'.repeat(CHUNK_SIZE + 100);

    setCachedJson('large', { text: largeText }, 600, { cache: store, properties });
    raw.delete('r4:v1:large:1');

    expect(getCachedJson('large', { cache: store, properties })).toBeNull();

    setCachedJson('small', { ok: true }, 600, { cache: store, properties });
    expect(getCachedJson('small', { cache: store, properties })).toEqual({ ok: true });

    bumpDataVersion({ properties });
    expect(getCachedJson('small', { cache: store, properties })).toBeNull();
  });
});

describe('setupSheets', () => {
  it('creates tabs, formats as plain text, seeds data, and is idempotent', () => {
    const spreadsheet = new MemorySpreadsheet();
    const properties = createMemoryProperties();

    const first = setupSheets({ spreadsheet, properties });
    expect(first.seededCategories).toBe(SEED_CATEGORIES.length);
    expect(first.seededArticles).toBe(SEED_ARTICLES.length);

    expect(spreadsheet.sheets.has(CATEGORIES_SHEET)).toBe(true);
    expect(spreadsheet.sheets.has(ARTICLES_SHEET)).toBe(true);
    expect(spreadsheet.sheets.has(EDITORS_SHEET)).toBe(true);
    expect(spreadsheet.sheets.get(ARTICLES_SHEET)?.lastNumberFormat).toBe('@');

    const second = setupSheets({ spreadsheet, properties });
    expect(second.seededCategories).toBe(0);
    expect(second.seededArticles).toBe(0);
    expect(spreadsheet.sheets.get(ARTICLES_SHEET)?.getLastRow()).toBe(SEED_ARTICLES.length + 1);
  });
});

describe('public API router and handlers', () => {
  function setupMockEnv(extraArticles: Article[] = []) {
    const spreadsheet = new MemorySpreadsheet();
    const properties = createMemoryProperties();
    const { store } = createMemoryCache();

    setupSheets({ spreadsheet, properties });
    const articlesSheet = spreadsheet.sheets.get(ARTICLES_SHEET)!;
    if (extraArticles.length > 0) {
      const startRow = articlesSheet.getLastRow() + 1;
      articlesSheet
        .getRange(startRow, 1, extraArticles.length, ARTICLE_HEADERS.length)
        .setValues(extraArticles.map(articleToRow));
    }

    return {
      spreadsheet,
      properties,
      cache: store,
      now: () => Date.parse('2026-12-09T12:00:00.000Z'),
    };
  }

  it('serves health, home, list, article, categories, and feed matching shared schemas', () => {
    const deps = setupMockEnv();

    const health = handleGetRequest({ action: 'health' }, deps);
    expect(health.ok).toBe(true);
    if (health.ok) {
      expect(healthDataSchema.parse(health.data).time).toBe('2026-12-09T12:00:00.000Z');
    }

    const home = handleGetRequest({ action: 'home' }, deps);
    expect(home.ok).toBe(true);
    if (home.ok) {
      const parsed = homeDataSchema.parse(home.data);
      expect(parsed.featured.length).toBeGreaterThan(0);
      expect(parsed.categories.length).toBe(SEED_CATEGORIES.length);
    }

    const list = handleGetRequest({ action: 'list', category: 'technology', pageSize: '5' }, deps);
    expect(list.ok).toBe(true);
    if (list.ok) {
      const parsed = listDataSchema.parse(list.data);
      expect(parsed.items.every((item) => item.categorySlug === 'technology')).toBe(true);
    }

    const firstSlug = SEED_ARTICLES[0]!.slug;
    const article = handleGetRequest({ action: 'article', slug: firstSlug }, deps);
    expect(article.ok).toBe(true);
    if (article.ok) {
      const parsed = articleDataSchema.parse(article.data);
      expect(parsed.article.slug).toBe(firstSlug);
      expect(parsed.related.length).toBeLessThanOrEqual(4);
    }

    const categories = handleGetRequest({ action: 'categories' }, deps);
    expect(categories.ok).toBe(true);
    if (categories.ok) {
      expect(categoriesDataSchema.parse(categories.data).categories.length).toBe(
        SEED_CATEGORIES.length,
      );
    }

    const feed = handleGetRequest({ action: 'feed', page: '1', pageSize: '50' }, deps);
    expect(feed.ok).toBe(true);
    if (feed.ok) {
      const expectedPublicCount = SEED_ARTICLES.filter((item) =>
        isPublicArticle(item, deps.now()),
      ).length;
      expect(feedDataSchema.parse(feed.data).items.length).toBe(expectedPublicCount);
    }
  });

  it('excludes draft and future-dated articles from all public endpoints', () => {
    const base = SEED_ARTICLES[0]!;
    const draftArticle: Article = {
      ...base,
      id: '11111111-1111-4111-8111-111111111111',
      slug: 'secret-draft-story',
      title: 'Secret Draft Story',
      status: 'draft',
      featured: true,
    };
    const scheduledArticle: Article = {
      ...base,
      id: '22222222-2222-4222-8222-222222222222',
      slug: 'future-scheduled-story',
      title: 'Future Scheduled Story',
      status: 'published',
      publishedAt: '2026-12-10T00:00:00.000Z',
      featured: true,
    };

    const deps = setupMockEnv([draftArticle, scheduledArticle]);

    const draftRes = handleGetRequest({ action: 'article', slug: 'secret-draft-story' }, deps);
    expect(draftRes).toEqual({
      ok: false,
      error: { code: 'NOT_FOUND', message: 'Article "secret-draft-story" not found' },
    });

    const scheduledRes = handleGetRequest(
      { action: 'article', slug: 'future-scheduled-story' },
      deps,
    );
    expect(scheduledRes).toEqual({
      ok: false,
      error: { code: 'NOT_FOUND', message: 'Article "future-scheduled-story" not found' },
    });

    const listRes = handleGetRequest({ action: 'list', pageSize: '30' }, deps);
    expect(listRes.ok).toBe(true);
    if (listRes.ok) {
      const slugs = listDataSchema.parse(listRes.data).items.map((item) => item.slug);
      expect(slugs).not.toContain('secret-draft-story');
      expect(slugs).not.toContain('future-scheduled-story');
    }

    const feedRes = handleGetRequest({ action: 'feed', pageSize: '50' }, deps);
    expect(feedRes.ok).toBe(true);
    if (feedRes.ok) {
      const slugs = feedDataSchema.parse(feedRes.data).items.map((item) => item.slug);
      expect(slugs).not.toContain('secret-draft-story');
      expect(slugs).not.toContain('future-scheduled-story');
    }
  });

  it('uses single getValues call and caches subsequent reads', () => {
    const deps = setupMockEnv();
    const articlesSheet = deps.spreadsheet.sheets.get(ARTICLES_SHEET)!;
    const spy = vi.spyOn(articlesSheet, 'getDataRange');

    handleGetRequest({ action: 'home' }, deps);
    handleGetRequest({ action: 'list' }, deps);
    handleGetRequest({ action: 'feed' }, deps);

    expect(spy).toHaveBeenCalledTimes(1);
    expect(articlesSheet.getValuesCalls).toBe(1);
  });

  it('returns BAD_REQUEST for invalid params or unknown action', () => {
    const deps = setupMockEnv();

    const unknown = handleGetRequest({ action: 'nope' }, deps);
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) {
      expect(unknown.error.code).toBe('BAD_REQUEST');
    }

    const badPage = handleGetRequest({ action: 'list', pageSize: '100' }, deps);
    expect(badPage.ok).toBe(false);
    if (!badPage.ok) {
      expect(badPage.error.code).toBe('BAD_REQUEST');
    }
  });
});
