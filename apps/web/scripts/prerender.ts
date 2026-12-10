import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createNewsApiClient, type Article, type Category, type NewsApiClient } from '@news/shared';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function buildArticleHeadTags(article: Article, siteUrl: string): string {
  const canonicalUrl = `${siteUrl}/article/${encodeURIComponent(article.slug)}`;
  const title = `${article.title} — The Daily Dispatch`;
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    headline: article.title,
    description: article.summary,
    image: [article.coverUrl],
    datePublished: article.publishedAt,
    dateModified: article.updatedAt,
    author: {
      '@type': 'Person',
      name: article.authorName,
    },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': canonicalUrl,
    },
  }).replaceAll('<', '\\u003c');

  return [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(article.summary)}" />`,
    `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`,
    `<meta property="og:type" content="article" />`,
    `<meta property="og:title" content="${escapeHtml(article.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(article.summary)}" />`,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`,
    `<meta property="og:image" content="${escapeHtml(article.coverUrl)}" />`,
    `<meta property="article:published_time" content="${escapeHtml(article.publishedAt)}" />`,
    `<meta property="article:modified_time" content="${escapeHtml(article.updatedAt)}" />`,
    `<meta property="article:author" content="${escapeHtml(article.authorName)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(article.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(article.summary)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(article.coverUrl)}" />`,
    `<script type="application/ld+json">${jsonLd}</script>`,
  ].join('\n    ');
}

function buildArticleFallbackBody(article: Article): string {
  const paragraphs = article.body
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter((block) => block.length > 0)
    .map((block) => `<p>${escapeHtml(block)}</p>`)
    .join('\n      ');

  return [
    '<article>',
    `  <h1>${escapeHtml(article.title)}</h1>`,
    `  <p>${escapeHtml(article.summary)}</p>`,
    `  <p>By ${escapeHtml(article.authorName)}</p>`,
    `  ${paragraphs}`,
    '</article>',
  ].join('\n      ');
}

export function renderArticleHtml(templateHtml: string, article: Article, siteUrl: string): string {
  const headTags = buildArticleHeadTags(article, siteUrl);
  const withoutTitle = templateHtml.replace(/<title>.*?<\/title>/is, '');
  const withHead = withoutTitle.replace('</head>', `    ${headTags}\n  </head>`);
  return withHead.replace('<div id="root"></div>', `<div id="root">${buildArticleFallbackBody(article)}</div>`);
}

export function buildSitemapXml(
  articles: Article[],
  categories: Category[],
  siteUrl: string,
): string {
  const urls: string[] = [
    `<url><loc>${escapeXml(`${siteUrl}/`)}</loc><changefreq>hourly</changefreq></url>`,
    ...categories.map(
      (cat) =>
        `<url><loc>${escapeXml(`${siteUrl}/category/${encodeURIComponent(cat.slug)}`)}</loc><changefreq>daily</changefreq></url>`,
    ),
    ...articles.map(
      (article) =>
        `<url><loc>${escapeXml(`${siteUrl}/article/${encodeURIComponent(article.slug)}`)}</loc><lastmod>${escapeXml(article.updatedAt)}</lastmod></url>`,
    ),
  ];

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map((u) => `  ${u}`),
    '</urlset>',
    '',
  ].join('\n');
}

export function buildRssXml(articles: Article[], siteUrl: string): string {
  const items = articles.slice(0, 50).map((article) => {
    const link = `${siteUrl}/article/${encodeURIComponent(article.slug)}`;
    const pubDate = new Date(article.publishedAt).toUTCString();
    return [
      '  <item>',
      `    <title>${escapeXml(article.title)}</title>`,
      `    <link>${escapeXml(link)}</link>`,
      `    <guid isPermaLink="true">${escapeXml(link)}</guid>`,
      `    <description>${escapeXml(article.summary)}</description>`,
      `    <pubDate>${escapeXml(pubDate)}</pubDate>`,
      '  </item>',
    ].join('\n');
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0">',
    '<channel>',
    '  <title>The Daily Dispatch</title>',
    `  <link>${escapeXml(siteUrl)}</link>`,
    '  <description>Independent reporting across world news, technology, economy, and culture.</description>',
    ...items,
    '</channel>',
    '</rss>',
    '',
  ].join('\n');
}

export function buildRobotsTxt(siteUrl: string): string {
  return `User-agent: *\nAllow: /\nDisallow: /admin\nSitemap: ${siteUrl}/sitemap.xml\n`;
}

export async function runPrerender(options?: {
  distDir?: string;
  siteUrl?: string;
  client?: NewsApiClient;
}): Promise<{ articleCount: number }> {
  const __dirname = dirname(fileURLToPath(import.meta.url));
  const distDir = options?.distDir ?? resolve(__dirname, '../dist');
  const siteUrl = (
    options?.siteUrl ??
    process.env.VITE_SITE_URL ??
    'https://news.example.com'
  ).replace(/\/$/, '');

  const client =
    options?.client ??
    createNewsApiClient({
      apiUrl: process.env.GAS_API_URL || process.env.VITE_API_URL,
      timeoutMs: 25_000,
    });

  const indexHtmlPath = resolve(distDir, 'index.html');
  const templateHtml = readFileSync(indexHtmlPath, 'utf8');

  const categoriesRes = await client.getCategories();
  if (!categoriesRes.ok) {
    throw new Error(`Prerender failed fetching categories: ${categoriesRes.error.message}`);
  }
  const categories = categoriesRes.data.categories;

  const allArticles: Article[] = [];
  let page = 1;
  const pageSize = 50;

  while (true) {
    const feedRes = await client.getFeed({ page, pageSize });
    if (!feedRes.ok) {
      throw new Error(`Prerender failed fetching feed page ${page}: ${feedRes.error.message}`);
    }
    allArticles.push(...feedRes.data.items);
    if (allArticles.length >= feedRes.data.total || feedRes.data.items.length < pageSize) {
      break;
    }
    page += 1;
  }

  const articleDir = resolve(distDir, 'article');
  mkdirSync(articleDir, { recursive: true });

  for (const article of allArticles) {
    const html = renderArticleHtml(templateHtml, article, siteUrl);
    writeFileSync(resolve(articleDir, `${article.slug}.html`), html, 'utf8');
  }

  writeFileSync(resolve(distDir, 'sitemap.xml'), buildSitemapXml(allArticles, categories, siteUrl), 'utf8');
  writeFileSync(resolve(distDir, 'rss.xml'), buildRssXml(allArticles, siteUrl), 'utf8');
  writeFileSync(resolve(distDir, 'robots.txt'), buildRobotsTxt(siteUrl), 'utf8');

  return { articleCount: allArticles.length };
}

const isMain = process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  const result = await runPrerender();
  console.log(`Prerendered ${result.articleCount} articles, sitemap.xml, rss.xml, and robots.txt.`);
}
