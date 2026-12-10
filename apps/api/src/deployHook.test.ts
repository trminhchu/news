import { describe, expect, it, vi } from 'vitest';
import { SEED_ARTICLES, type Article } from '@news/shared';
import type { PropertyStore } from './cache.js';
import {
  CACHE_PURGE_SECRET_PROPERTY,
  CACHE_PURGE_URL_PROPERTY,
  DEPLOY_HOOK_URL_PROPERTY,
  LAST_REBUILD_CHECK_MS_PROPERTY,
  SITE_DIRTY_PROPERTY,
  triggerDeployIfNeeded,
} from './deployHook.js';
import {
  ARTICLE_HEADERS,
  ARTICLES_SHEET,
  articleToRow,
  setupSheets,
  type SheetLike,
  type SpreadsheetLike,
} from './repo/sheets.js';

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
  getLastRow = () => this.rows.length;
  getMaxRows = () => Math.max(this.rows.length, 100);
  getDataRange = () => ({ getValues: () => this.rows.map((r) => [...r]) });
  getRange(row: number, column: number, numRows: number, numColumns: number) {
    return {
      setValues: (values: unknown[][]) => {
        for (let r = 0; r < numRows; r += 1) {
          const idx = row - 1 + r;
          while (this.rows.length <= idx) this.rows.push([]);
          const target = this.rows[idx]!;
          const src = values[r] ?? [];
          for (let c = 0; c < numColumns; c += 1) {
            target[column - 1 + c] = String(src[c] ?? '');
          }
        }
      },
      setNumberFormat: () => undefined,
    };
  }
}

class MemorySpreadsheet implements SpreadsheetLike {
  sheets = new Map<string, MemorySheet>();
  getSheetByName = (name: string) => this.sheets.get(name) ?? null;
  insertSheet = (name: string) => {
    const s = new MemorySheet();
    this.sheets.set(name, s);
    return s;
  };
}

describe('deployHook', () => {
  it('triggers hook when dirty and clears dirty flag on 200', () => {
    const properties = createMemoryProperties({
      [DEPLOY_HOOK_URL_PROPERTY]: 'https://api.cloudflare.com/client/v4/pages/webhooks/deploy_hooks/abc',
      [SITE_DIRTY_PROPERTY]: 'true',
    });
    const postSpy = vi.fn().mockReturnValue({
      getResponseCode: () => 200,
      getContentText: () => '{"success":true}',
    });

    const result = triggerDeployIfNeeded({
      properties,
      hookPoster: { post: postSpy },
      now: () => 1_700_000_000_000,
    });

    expect(result).toEqual({ triggered: true, reason: 'dirty' });
    expect(postSpy).toHaveBeenCalledTimes(1);
    expect(properties.getProperty(SITE_DIRTY_PROPERTY)).toBe('false');
  });

  it('triggers hook when a scheduled article becomes due', () => {
    const spreadsheet = new MemorySpreadsheet();
    const lastCheckMs = Date.parse('2026-12-09T12:00:00.000Z');
    const nowMs = Date.parse('2026-12-09T12:10:00.000Z');

    const properties = createMemoryProperties({
      [DEPLOY_HOOK_URL_PROPERTY]: 'https://api.cloudflare.com/hook',
      [SITE_DIRTY_PROPERTY]: 'false',
      [LAST_REBUILD_CHECK_MS_PROPERTY]: String(lastCheckMs),
    });

    setupSheets({ spreadsheet, properties });
    const scheduled: Article = {
      ...SEED_ARTICLES[0]!,
      id: '99999999-9999-4999-8999-999999999999',
      slug: 'scheduled-due-now',
      status: 'published',
      publishedAt: '2026-12-09T12:05:00.000Z',
    };
    const sheet = spreadsheet.sheets.get(ARTICLES_SHEET)!;
    sheet.getRange(sheet.getLastRow() + 1, 1, 1, ARTICLE_HEADERS.length).setValues([articleToRow(scheduled)]);

    const postSpy = vi.fn().mockReturnValue({
      getResponseCode: () => 200,
      getContentText: () => 'ok',
    });

    const result = triggerDeployIfNeeded({
      spreadsheet,
      properties,
      hookPoster: { post: postSpy },
      now: () => nowMs,
    });

    expect(result).toEqual({ triggered: true, reason: 'scheduled_due' });
    expect(postSpy).toHaveBeenCalledTimes(1);

    // Second check 1 minute later with no new due articles is clean
    const second = triggerDeployIfNeeded({
      spreadsheet,
      properties,
      hookPoster: { post: postSpy },
      now: () => nowMs + 60_000,
    });
    expect(second).toEqual({ triggered: false, reason: 'clean' });
    expect(postSpy).toHaveBeenCalledTimes(1);
  });

  it('preserves dirty flag when hook POST fails', () => {
    const properties = createMemoryProperties({
      [DEPLOY_HOOK_URL_PROPERTY]: 'https://api.cloudflare.com/hook',
      [SITE_DIRTY_PROPERTY]: 'true',
    });
    const postSpy = vi.fn().mockReturnValue({
      getResponseCode: () => 500,
      getContentText: () => 'error',
    });

    const result = triggerDeployIfNeeded({
      properties,
      hookPoster: { post: postSpy },
    });

    expect(result).toEqual({ triggered: false, reason: 'hook_failed' });
    expect(properties.getProperty(SITE_DIRTY_PROPERTY)).toBe('true');
  });

  it('calls cache purge endpoint when CACHE_PURGE_URL and CACHE_PURGE_SECRET are set', () => {
    const properties = createMemoryProperties({
      [DEPLOY_HOOK_URL_PROPERTY]: 'https://api.cloudflare.com/hook',
      [SITE_DIRTY_PROPERTY]: 'true',
      [CACHE_PURGE_URL_PROPERTY]: 'https://news.example.com/api',
      [CACHE_PURGE_SECRET_PROPERTY]: 'secret-123',
    });
    const postSpy = vi.fn().mockReturnValue({
      getResponseCode: () => 200,
      getContentText: () => 'ok',
    });
    const postJsonSpy = vi.fn().mockReturnValue({
      getResponseCode: () => 200,
      getContentText: () => '{"ok":true}',
    });

    const result = triggerDeployIfNeeded({
      properties,
      hookPoster: { post: postSpy, postJson: postJsonSpy },
      now: () => 1_700_000_000_000,
    });

    expect(result).toEqual({ triggered: true, reason: 'dirty' });
    expect(postJsonSpy).toHaveBeenCalledWith(
      'https://news.example.com/api',
      { action: 'cache.purge' },
      { 'X-Cache-Purge-Secret': 'secret-123' },
    );
  });
});
