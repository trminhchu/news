import { describe, expect, it } from 'vitest';
import { createNewsApiClient } from './client.js';
import { SEED_ARTICLES, SEED_CATEGORIES } from './seed.js';

describe('seed data and mock API client', () => {
  it('provides 20 seed articles across 4 categories', () => {
    expect(SEED_CATEGORIES).toHaveLength(4);
    expect(SEED_ARTICLES).toHaveLength(20);

    for (const category of SEED_CATEGORIES) {
      const count = SEED_ARTICLES.filter((item) => item.categorySlug === category.slug).length;
      expect(count).toBe(5);
    }
  });

  it('selects the in-memory mock when apiUrl is empty and excludes drafts/future articles', async () => {
    const fixedNow = Date.parse('2026-12-08T12:00:00Z');
    const client = createNewsApiClient({ apiUrl: '', now: () => fixedNow });

    const home = await client.getHome();
    expect(home.ok).toBe(true);
    if (home.ok) {
      const slugs = [...home.data.featured, ...home.data.latest].map((a) => a.slug);
      expect(slugs).not.toContain('high-speed-rail-environmental-corridor-review-opens');
      expect(slugs).not.toContain('cross-border-health-data-exchange-scheduled');
      expect(slugs).not.toContain('winter-chamber-music-series-announces-program');
    }

    const draftLookup = await client.getArticle({
      slug: 'high-speed-rail-environmental-corridor-review-opens',
    });
    expect(draftLookup.ok).toBe(false);
    if (!draftLookup.ok) {
      expect(draftLookup.error.code).toBe('NOT_FOUND');
    }
  });

  it('supports filtering, pagination, admin CRUD, and version conflict detection', async () => {
    let currentMs = Date.parse('2026-12-08T12:00:00Z');
    const client = createNewsApiClient({ now: () => currentMs });

    const techList = await client.getList({ category: 'technology', page: 1, pageSize: 2 });
    expect(techList.ok).toBe(true);
    if (techList.ok) {
      expect(techList.data.items).toHaveLength(2);
      expect(techList.data.total).toBe(4);
      expect('body' in techList.data.items[0]!).toBe(false);
    }

    const created = await client.adminCreate(
      {
        title: 'Đà Nẵng Tech Hub Expands', // intentional diacritics test via slugify
        summary: 'New hardware lab opens in Da Nang.',
        body: 'Full article body content.',
        categorySlug: 'technology',
        tags: ['da-nang', 'hardware'],
        coverUrl: 'https://images.example.com/articles/da-nang.jpg',
        coverAlt: 'Modern innovation center facade',
        authorName: 'Minh Tran',
        status: 'draft',
        featured: false,
        publishedAt: '2026-12-08T12:00:00Z',
      },
      'dev-token',
    );
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    expect(created.data.slug).toBe('da-nang-tech-hub-expands');
    expect(created.data.version).toBe(1);

    currentMs += 1000;
    const conflict = await client.adminUpdate(
      {
        id: created.data.id,
        version: 99,
        title: 'Stale Write Attempt',
      },
      'dev-token',
    );
    expect(conflict.ok).toBe(false);
    if (!conflict.ok) {
      expect(conflict.error.code).toBe('CONFLICT');
    }

    const published = await client.adminPublish(
      {
        id: created.data.id,
        version: created.data.version,
      },
      'dev-token',
    );
    expect(published.ok).toBe(true);
    if (published.ok) {
      expect(published.data.status).toBe('published');
      expect(published.data.version).toBe(2);
    }

    const fetchedPublic = await client.getArticle({ slug: created.data.slug });
    expect(fetchedPublic.ok).toBe(true);
  });

  it('sends POST requests with Content-Type text/plain;charset=utf-8 when apiUrl is set', async () => {
    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;
    const mockFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      capturedInit = init;
      return new Response(
        JSON.stringify({
          ok: true,
          data: {
            items: [],
            total: 0,
            page: 1,
            pageSize: 20,
          },
        }),
        { status: 200 },
      );
    };

    const client = createNewsApiClient({
      apiUrl: 'https://script.google.com/macros/s/test/exec',
      fetchImpl: mockFetch,
    });

    const res = await client.adminList({ page: 1, pageSize: 20 }, 'test-id-token');
    expect(res.ok).toBe(true);
    expect(capturedUrl).toBe('https://script.google.com/macros/s/test/exec');
    expect(capturedInit?.method).toBe('POST');
    expect(capturedInit?.redirect).toBe('follow');
    expect(capturedInit?.credentials).toBe('same-origin');
    expect((capturedInit?.headers as Record<string, string>)['Content-Type']).toBe(
      'text/plain;charset=utf-8',
    );
  });

  it('supports mock adminLogin, adminSession, and adminLogout', async () => {
    const client = createNewsApiClient({ apiUrl: '' });
    const initialSession = await client.adminSession();
    expect(initialSession.ok).toBe(false);

    const loginRes = await client.adminLogin('mock-google-token');
    expect(loginRes.ok).toBe(true);
    if (loginRes.ok) {
      expect(loginRes.data.editor.active).toBe(true);
    }

    const activeSession = await client.adminSession();
    expect(activeSession.ok).toBe(true);

    const listRes = await client.adminList({ page: 1, pageSize: 5 });
    expect(listRes.ok).toBe(true);

    const logoutRes = await client.adminLogout();
    expect(logoutRes.ok).toBe(true);

    const afterLogout = await client.adminSession();
    expect(afterLogout.ok).toBe(false);
  });
});
