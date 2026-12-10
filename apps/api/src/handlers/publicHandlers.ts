import {
  articleQuerySchema,
  articleSummarySchema,
  feedQuerySchema,
  isPublicArticle,
  listQuerySchema,
  type ApiErrorCode,
  type Article,
  type ArticleData,
  type ArticleSummary,
  type CategoriesData,
  type Category,
  type FeedData,
  type HealthData,
  type HomeData,
  type ListData,
} from '@news/shared';
import {
  CACHE_TTL_SECONDS,
  getCachedJson,
  setCachedJson,
  type CacheDependencies,
} from '../cache.js';
import { listAllArticles, listCategories } from '../repo/newsRepo.js';
import type { SheetsDependencies } from '../repo/sheets.js';

export class ApiHandlerError extends Error {
  readonly code: ApiErrorCode;

  constructor(code: ApiErrorCode, message: string) {
    super(message);
    this.name = 'ApiHandlerError';
    this.code = code;
  }
}

export interface HandlerDependencies extends CacheDependencies, SheetsDependencies {
  now?: () => number;
}

function toSummary(article: Article): ArticleSummary {
  const copy = { ...article } as Partial<Article>;
  delete copy.body;
  return articleSummarySchema.parse(copy);
}

function paginate<T>(items: T[], page: number, pageSize: number): { items: T[]; total: number } {
  const total = items.length;
  const start = (page - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    total,
  };
}

function getAllArticlesCached(deps?: HandlerDependencies): Article[] {
  const cached = getCachedJson<Article[]>('articles:all', deps);
  if (cached) {
    return cached;
  }
  const fresh = listAllArticles(deps);
  setCachedJson('articles:all', fresh, CACHE_TTL_SECONDS, deps);
  setCachedJson('articles:summaries', fresh.map(toSummary), CACHE_TTL_SECONDS, deps);
  return fresh;
}

function getAllArticleSummariesCached(deps?: HandlerDependencies): ArticleSummary[] {
  const cached = getCachedJson<ArticleSummary[]>('articles:summaries', deps);
  if (cached) {
    return cached;
  }
  return getAllArticlesCached(deps).map(toSummary);
}

function getPublicArticles(deps?: HandlerDependencies): Article[] {
  const nowMs = deps?.now ? deps.now() : Date.now();
  return getAllArticlesCached(deps)
    .filter((article) => isPublicArticle(article, nowMs))
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

function getPublicArticleSummaries(deps?: HandlerDependencies): ArticleSummary[] {
  const nowMs = deps?.now ? deps.now() : Date.now();
  return getAllArticleSummariesCached(deps)
    .filter((article) => isPublicArticle(article, nowMs))
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

function getCategoriesCached(deps?: HandlerDependencies): Category[] {
  const cached = getCachedJson<Category[]>('categories:all', deps);
  if (cached) {
    return cached;
  }
  const fresh = listCategories(deps);
  setCachedJson('categories:all', fresh, CACHE_TTL_SECONDS, deps);
  return fresh;
}

export function handleHealth(deps?: HandlerDependencies): HealthData {
  const nowMs = deps?.now ? deps.now() : Date.now();
  return { time: new Date(nowMs).toISOString() };
}

export function handleHome(deps?: HandlerDependencies): HomeData {
  const publicSummaries = getPublicArticleSummaries(deps);
  const featured = publicSummaries.filter((article) => article.featured).slice(0, 4);
  const latest = publicSummaries.slice(0, 12);
  const categories = getCategoriesCached(deps);
  return { featured, latest, categories };
}

export function handleList(params: Record<string, string | undefined>, deps?: HandlerDependencies): ListData {
  const parsed = listQuerySchema.parse(params);
  let filtered = getPublicArticleSummaries(deps);

  if (parsed.category) {
    filtered = filtered.filter((article) => article.categorySlug === parsed.category);
  }
  if (parsed.q) {
    const qLower = parsed.q.toLowerCase();
    filtered = filtered.filter(
      (article) =>
        article.title.toLowerCase().includes(qLower) ||
        article.summary.toLowerCase().includes(qLower) ||
        article.tags.some((tag) => tag.toLowerCase().includes(qLower)),
    );
  }

  const paged = paginate(filtered, parsed.page, parsed.pageSize);
  return {
    items: paged.items,
    total: paged.total,
    page: parsed.page,
    pageSize: parsed.pageSize,
  };
}

export function handleArticle(
  params: Record<string, string | undefined>,
  deps?: HandlerDependencies,
): ArticleData {
  const parsed = articleQuerySchema.parse(params);
  const publicArticles = getPublicArticles(deps);
  const article = publicArticles.find((item) => item.slug === parsed.slug);
  if (!article) {
    throw new ApiHandlerError('NOT_FOUND', `Article "${parsed.slug}" not found`);
  }

  const related = publicArticles
    .filter((item) => item.id !== article.id)
    .sort((a, b) => {
      const aSameCategory = a.categorySlug === article.categorySlug ? 1 : 0;
      const bSameCategory = b.categorySlug === article.categorySlug ? 1 : 0;
      if (aSameCategory !== bSameCategory) {
        return bSameCategory - aSameCategory;
      }
      const aTagOverlap = a.tags.filter((tag) => article.tags.includes(tag)).length;
      const bTagOverlap = b.tags.filter((tag) => article.tags.includes(tag)).length;
      return bTagOverlap - aTagOverlap;
    })
    .slice(0, 4)
    .map(toSummary);

  return { article, related };
}

export function handleCategories(deps?: HandlerDependencies): CategoriesData {
  return { categories: getCategoriesCached(deps) };
}

export function handleFeed(params: Record<string, string | undefined>, deps?: HandlerDependencies): FeedData {
  const parsed = feedQuerySchema.parse(params);
  const publicArticles = getPublicArticles(deps);
  const paged = paginate(publicArticles, parsed.page, parsed.pageSize);
  return {
    items: paged.items,
    total: paged.total,
    page: parsed.page,
    pageSize: parsed.pageSize,
  };
}
