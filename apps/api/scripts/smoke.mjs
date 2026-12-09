import {
  apiResponseSchema,
  articleDataSchema,
  categoriesDataSchema,
  feedDataSchema,
  healthDataSchema,
  homeDataSchema,
  listDataSchema,
} from '@news/shared';

const apiUrl = process.argv[2] ?? process.env.VITE_API_URL;
if (!apiUrl) {
  console.error('Usage: node scripts/smoke.mjs <DEPLOYED_WEB_APP_URL>');
  process.exit(1);
}

async function callAction(action, params = {}) {
  const url = new URL(apiUrl);
  url.searchParams.set('action', action);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, String(value));
  }
  const response = await fetch(url.toString(), { redirect: 'follow' });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} for action=${action}`);
  }
  return response.json();
}

const health = apiResponseSchema(healthDataSchema).parse(await callAction('health'));
if (!health.ok) throw new Error(`health failed: ${health.error.message}`);
console.log('✓ health:', health.data.time);

const categories = apiResponseSchema(categoriesDataSchema).parse(await callAction('categories'));
if (!categories.ok) throw new Error(`categories failed: ${categories.error.message}`);
console.log(`✓ categories: ${categories.data.categories.length} items`);

const home = apiResponseSchema(homeDataSchema).parse(await callAction('home'));
if (!home.ok) throw new Error(`home failed: ${home.error.message}`);
console.log(`✓ home: ${home.data.featured.length} featured, ${home.data.latest.length} latest`);

const list = apiResponseSchema(listDataSchema).parse(await callAction('list', { page: 1, pageSize: 5 }));
if (!list.ok) throw new Error(`list failed: ${list.error.message}`);
console.log(`✓ list: ${list.data.items.length}/${list.data.total}`);

const firstSlug = home.data.latest[0]?.slug ?? list.data.items[0]?.slug;
if (!firstSlug) throw new Error('No public article found to test action=article');

const article = apiResponseSchema(articleDataSchema).parse(
  await callAction('article', { slug: firstSlug }),
);
if (!article.ok) throw new Error(`article failed: ${article.error.message}`);
console.log(`✓ article: "${article.data.article.title}" (${article.data.related.length} related)`);

const feed = apiResponseSchema(feedDataSchema).parse(await callAction('feed', { page: 1, pageSize: 50 }));
if (!feed.ok) throw new Error(`feed failed: ${feed.error.message}`);
console.log(`✓ feed: ${feed.data.items.length}/${feed.data.total}`);

console.log('All public API smoke checks passed.');
