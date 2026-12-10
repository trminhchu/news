import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createNewsApiClient, type NewsApiClient } from '@news/shared';
import { runPrerender } from './prerender';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('prerender', () => {
  it('generates article HTML with meta/JSON-LD, sitemap.xml, rss.xml, and robots.txt', async () => {
    const distDir = mkdtempSync(join(tmpdir(), 'news-prerender-'));
    tempDirs.push(distDir);
    mkdirSync(join(distDir, 'assets'), { recursive: true });
    writeFileSync(join(distDir, 'assets', 'index-test.css'), 'body{color:#111}', 'utf8');
    writeFileSync(
      join(distDir, 'index.html'),
      '<!doctype html><html><head><title>News</title><link rel="stylesheet" crossorigin href="/assets/index-test.css"></head><body><div id="root"></div></body></html>',
      'utf8',
    );

    const client = createNewsApiClient();
    const result = await runPrerender({
      distDir,
      siteUrl: 'https://news.example.com',
      client,
    });

    expect(result.articleCount).toBeGreaterThan(0);

    const feedRes = await client.getFeed({ page: 1, pageSize: 50 });
    expect(feedRes.ok).toBe(true);
    if (!feedRes.ok) return;

    const firstArticle = feedRes.data.items[0]!;
    const articleHtmlPath = join(distDir, 'article', `${firstArticle.slug}.html`);
    expect(existsSync(articleHtmlPath)).toBe(true);

    const indexHtml = readFileSync(join(distDir, 'index.html'), 'utf8');
    expect(indexHtml).toContain('<style>body{color:#111}</style>');
    expect(indexHtml).not.toContain('href="/assets/index-test.css"');
    expect(indexHtml).toContain('window.__DEVTHINGS_SNAPSHOT__=');

    const html = readFileSync(articleHtmlPath, 'utf8');
    expect(html).toContain(`<title>${firstArticle.title}`);
    expect(html).toContain('property="og:title"');
    expect(html).toContain('name="twitter:card"');
    expect(html).toContain('"@type":"BlogPosting"');
    expect(html).toContain(`<h1>${firstArticle.title}</h1>`);

    const sitemap = readFileSync(join(distDir, 'sitemap.xml'), 'utf8');
    expect(sitemap).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(sitemap).toContain(`https://news.example.com/article/${firstArticle.slug}`);

    const rss = readFileSync(join(distDir, 'rss.xml'), 'utf8');
    expect(rss).toContain('<rss version="2.0">');
    expect(rss).toContain(`<title>${firstArticle.title}</title>`);

    const robots = readFileSync(join(distDir, 'robots.txt'), 'utf8');
    expect(robots).toContain('Disallow: /admin');
    expect(robots).toContain('Sitemap: https://news.example.com/sitemap.xml');
  });

  it('throws and fails the build if the API call fails', async () => {
    const distDir = mkdtempSync(join(tmpdir(), 'news-prerender-fail-'));
    tempDirs.push(distDir);
    mkdirSync(join(distDir, 'assets'), { recursive: true });
    writeFileSync(join(distDir, 'assets', 'index-test.css'), 'body{color:#111}', 'utf8');
    writeFileSync(
      join(distDir, 'index.html'),
      '<!doctype html><html><head><title>News</title><link rel="stylesheet" crossorigin href="/assets/index-test.css"></head><body><div id="root"></div></body></html>',
      'utf8',
    );

    const baseClient = createNewsApiClient();
    const failingClient: NewsApiClient = {
      ...baseClient,
      getFeed: async () => ({
        ok: false,
        error: { code: 'INTERNAL', message: 'Upstream API unavailable' },
      }),
    };

    await expect(
      runPrerender({ distDir, siteUrl: 'https://news.example.com', client: failingClient }),
    ).rejects.toThrow('Upstream API unavailable');
  });
});
