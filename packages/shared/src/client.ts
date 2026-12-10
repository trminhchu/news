import { z } from 'zod';
import {
  adminListDataSchema,
  adminListQuerySchema,
  adminLogoutDataSchema,
  adminSessionDataSchema,
  apiResponseSchema,
  articleDataSchema,
  articleQuerySchema,
  articleSchema,
  articleSummarySchema,
  categoriesDataSchema,
  createArticleInputSchema,
  feedDataSchema,
  feedQuerySchema,
  healthDataSchema,
  homeDataSchema,
  isPublicArticle,
  listDataSchema,
  listQuerySchema,
  updateArticleInputSchema,
  type AdminListData,
  type AdminListQuery,
  type AdminLogoutData,
  type AdminPublishInput,
  type AdminSessionData,
  type AdminUnpublishInput,
  type ApiResponse,
  type Article,
  type ArticleData,
  type ArticleQuery,
  type ArticleSummary,
  type CategoriesData,
  type Category,
  type CreateArticleInput,
  type Editor,
  type FeedData,
  type FeedQuery,
  type HealthData,
  type HomeData,
  type ListData,
  type ListQuery,
  type UpdateArticleInput,
} from './schemas.js';
import { SEED_ARTICLES, SEED_CATEGORIES } from './seed.js';
import { slugify } from './slugify.js';

export interface NewsApiClient {
  getHealth(): Promise<ApiResponse<HealthData>>;
  getHome(): Promise<ApiResponse<HomeData>>;
  getList(query?: Partial<ListQuery>): Promise<ApiResponse<ListData>>;
  getArticle(query: ArticleQuery): Promise<ApiResponse<ArticleData>>;
  getCategories(): Promise<ApiResponse<CategoriesData>>;
  getFeed(query?: Partial<FeedQuery>): Promise<ApiResponse<FeedData>>;
  adminLogin(idToken: string): Promise<ApiResponse<AdminSessionData>>;
  adminSession(): Promise<ApiResponse<AdminSessionData>>;
  adminLogout(): Promise<ApiResponse<AdminLogoutData>>;
  adminList(query?: Partial<AdminListQuery>, idToken?: string): Promise<ApiResponse<AdminListData>>;
  adminGet(id: string, idToken?: string): Promise<ApiResponse<Article>>;
  adminCreate(payload: CreateArticleInput, idToken?: string): Promise<ApiResponse<Article>>;
  adminUpdate(payload: UpdateArticleInput, idToken?: string): Promise<ApiResponse<Article>>;
  adminPublish(payload: AdminPublishInput, idToken?: string): Promise<ApiResponse<Article>>;
  adminUnpublish(payload: AdminUnpublishInput, idToken?: string): Promise<ApiResponse<Article>>;
}

export interface CreateNewsApiClientOptions {
  apiUrl?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  now?: () => number;
  seedArticles?: Article[];
  seedCategories?: Category[];
}

function toSummary(article: Article): ArticleSummary {
  const summary = { ...article } as Partial<Article>;
  delete summary.body;
  return articleSummarySchema.parse(summary);
}

function paginate<T>(items: T[], page: number, pageSize: number): { items: T[]; total: number } {
  const total = items.length;
  const start = (page - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    total,
  };
}

function ok<T>(dataSchema: z.ZodType<T, z.ZodTypeDef, unknown>, data: T): ApiResponse<T> {
  const parsed = dataSchema.safeParse(data);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: 'INTERNAL',
        message: `Response validation failed: ${parsed.error.issues[0]?.message ?? 'invalid payload'}`,
      },
    };
  }
  return { ok: true, data: parsed.data };
}

function err(
  code: 'BAD_REQUEST' | 'UNAUTHORIZED' | 'NOT_FOUND' | 'CONFLICT' | 'BUSY' | 'INTERNAL',
  message: string,
): ApiResponse<never> {
  return { ok: false, error: { code, message } };
}

export function createMockNewsApiClient(options: {
  now?: () => number;
  seedArticles?: Article[];
  seedCategories?: Category[];
} = {}): NewsApiClient {
  const nowFn = options.now ?? (() => Date.now());
  const categories: Category[] = [...(options.seedCategories ?? SEED_CATEGORIES)].sort(
    (a, b) => a.order - b.order,
  );
  let articles: Article[] = (options.seedArticles ?? SEED_ARTICLES).map((item) => ({
    ...item,
    tags: [...item.tags],
  }));

  const getPublicArticles = (): Article[] => {
    const nowMs = nowFn();
    return articles
      .filter((item) => isPublicArticle(item, nowMs))
      .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  };

  const ensureUniqueSlug = (base: string, excludeId?: string): string => {
    const root = slugify(base) || 'article';
    let candidate = root;
    let counter = 2;
    while (articles.some((item) => item.slug === candidate && item.id !== excludeId)) {
      candidate = `${root}-${counter}`;
      counter += 1;
    }
    return candidate;
  };

  const MOCK_SESSION_KEY = 'news_mock_admin_session';
  const MOCK_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
  const MOCK_EDITOR: Editor = {
    email: 'editor@news.example.com',
    name: 'Mock Editor',
    role: 'admin',
    active: true,
  };

  function readMockSession(): AdminSessionData | null {
    if (sessionData) {
      if (Date.parse(sessionData.expiresAt) > nowFn()) {
        return sessionData;
      }
      sessionData = null;
    }
    try {
      const storage = (globalThis as { sessionStorage?: Storage }).sessionStorage;
      const raw = storage?.getItem(MOCK_SESSION_KEY);
      if (!raw) {
        return null;
      }
      const parsed = adminSessionDataSchema.safeParse(JSON.parse(raw));
      if (!parsed.success || Date.parse(parsed.data.expiresAt) <= nowFn()) {
        storage?.removeItem(MOCK_SESSION_KEY);
        return null;
      }
      sessionData = parsed.data;
      return sessionData;
    } catch {
      return null;
    }
  }

  function writeMockSession(data: AdminSessionData | null): void {
    sessionData = data;
    try {
      const storage = (globalThis as { sessionStorage?: Storage }).sessionStorage;
      if (!storage) {
        return;
      }
      if (data) {
        storage.setItem(MOCK_SESSION_KEY, JSON.stringify(data));
      } else {
        storage.removeItem(MOCK_SESSION_KEY);
      }
    } catch {
      // Ignore storage errors in restricted environments
    }
  }

  let sessionData: AdminSessionData | null = null;

  const requireAuth = (idToken?: string): ApiResponse<never> | null => {
    if (idToken && idToken.trim().length > 0) {
      return null;
    }
    if (readMockSession()) {
      return null;
    }
    return err('UNAUTHORIZED', 'Missing admin session');
  };

  return {
    async getHealth() {
      return ok(healthDataSchema, { time: new Date(nowFn()).toISOString() });
    },

    async getHome() {
      const publicArticles = getPublicArticles();
      const featured = publicArticles.filter((item) => item.featured).map(toSummary);
      const latest = publicArticles.slice(0, 12).map(toSummary);
      return ok(homeDataSchema, {
        featured,
        latest,
        categories,
      });
    },

    async getList(query = {}) {
      const parsed = listQuerySchema.safeParse(query);
      if (!parsed.success) {
        return err('BAD_REQUEST', parsed.error.issues[0]?.message ?? 'Invalid list query');
      }
      const { category, q, page, pageSize } = parsed.data;
      let filtered = getPublicArticles();
      if (category) {
        filtered = filtered.filter((item) => item.categorySlug === category);
      }
      if (q) {
        const needle = q.toLowerCase();
        filtered = filtered.filter(
          (item) =>
            item.title.toLowerCase().includes(needle) ||
            item.summary.toLowerCase().includes(needle) ||
            item.tags.some((tag) => tag.toLowerCase().includes(needle)),
        );
      }
      const paged = paginate(filtered.map(toSummary), page, pageSize);
      return ok(listDataSchema, {
        ...paged,
        page,
        pageSize,
      });
    },

    async getArticle(query) {
      const parsed = articleQuerySchema.safeParse(query);
      if (!parsed.success) {
        return err('BAD_REQUEST', parsed.error.issues[0]?.message ?? 'Invalid article query');
      }
      const target = getPublicArticles().find((item) => item.slug === parsed.data.slug);
      if (!target) {
        return err('NOT_FOUND', 'Article not found');
      }
      const related = getPublicArticles()
        .filter((item) => item.id !== target.id && item.categorySlug === target.categorySlug)
        .slice(0, 4)
        .map(toSummary);
      return ok(articleDataSchema, {
        article: target,
        related,
      });
    },

    async getCategories() {
      return ok(categoriesDataSchema, { categories });
    },

    async getFeed(query = {}) {
      const parsed = feedQuerySchema.safeParse(query);
      if (!parsed.success) {
        return err('BAD_REQUEST', parsed.error.issues[0]?.message ?? 'Invalid feed query');
      }
      const { page, pageSize } = parsed.data;
      const paged = paginate(getPublicArticles(), page, pageSize);
      return ok(feedDataSchema, {
        ...paged,
        page,
        pageSize,
      });
    },

    async adminLogin(idToken) {
      if (!idToken || idToken.trim().length === 0) {
        return err('UNAUTHORIZED', 'Missing ID token');
      }
      const nextSession: AdminSessionData = {
        editor: MOCK_EDITOR,
        expiresAt: new Date(nowFn() + MOCK_SESSION_TTL_MS).toISOString(),
      };
      writeMockSession(nextSession);
      return ok(adminSessionDataSchema, nextSession);
    },

    async adminSession() {
      const current = readMockSession();
      if (!current) {
        return err('UNAUTHORIZED', 'No active session');
      }
      return ok(adminSessionDataSchema, current);
    },

    async adminLogout() {
      writeMockSession(null);
      return ok(adminLogoutDataSchema, { loggedOut: true });
    },

    async adminList(query = {}, idToken) {
      const authError = requireAuth(idToken);
      if (authError) {
        return authError;
      }
      const parsed = adminListQuerySchema.safeParse(query);
      if (!parsed.success) {
        return err('BAD_REQUEST', parsed.error.issues[0]?.message ?? 'Invalid admin list query');
      }
      const { status, q, page, pageSize } = parsed.data;
      let filtered = [...articles].sort(
        (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
      );
      if (status) {
        filtered = filtered.filter((item) => item.status === status);
      }
      if (q) {
        const needle = q.toLowerCase();
        filtered = filtered.filter(
          (item) =>
            item.title.toLowerCase().includes(needle) ||
            item.slug.toLowerCase().includes(needle) ||
            item.summary.toLowerCase().includes(needle),
        );
      }
      const paged = paginate(filtered, page, pageSize);
      return ok(adminListDataSchema, {
        ...paged,
        page,
        pageSize,
      });
    },

    async adminGet(id, idToken) {
      const authError = requireAuth(idToken);
      if (authError) {
        return authError;
      }
      const found = articles.find((item) => item.id === id);
      if (!found) {
        return err('NOT_FOUND', 'Article not found');
      }
      return ok(articleSchema, found);
    },

    async adminCreate(payload, idToken) {
      const authError = requireAuth(idToken);
      if (authError) {
        return authError;
      }
      const parsed = createArticleInputSchema.safeParse(payload);
      if (!parsed.success) {
        return err('BAD_REQUEST', parsed.error.issues[0]?.message ?? 'Invalid create payload');
      }
      const nowIso = new Date(nowFn()).toISOString();
      const slugSource = parsed.data.slug && parsed.data.slug.length > 0 ? parsed.data.slug : parsed.data.title;
      const created: Article = {
        id: crypto.randomUUID(),
        slug: ensureUniqueSlug(slugSource),
        title: parsed.data.title,
        summary: parsed.data.summary,
        body: parsed.data.body,
        categorySlug: parsed.data.categorySlug,
        tags: [...parsed.data.tags],
        coverUrl: parsed.data.coverUrl,
        coverAlt: parsed.data.coverAlt,
        sourceName: parsed.data.sourceName,
        sourceUrl: parsed.data.sourceUrl,
        authorName: parsed.data.authorName,
        status: parsed.data.status,
        featured: parsed.data.featured,
        publishedAt: parsed.data.publishedAt,
        createdAt: nowIso,
        updatedAt: nowIso,
        version: 1,
      };
      articles = [created, ...articles];
      return ok(articleSchema, created);
    },

    async adminUpdate(payload, idToken) {
      const authError = requireAuth(idToken);
      if (authError) {
        return authError;
      }
      const parsed = updateArticleInputSchema.safeParse(payload);
      if (!parsed.success) {
        return err('BAD_REQUEST', parsed.error.issues[0]?.message ?? 'Invalid update payload');
      }
      const index = articles.findIndex((item) => item.id === parsed.data.id);
      if (index === -1) {
        return err('NOT_FOUND', 'Article not found');
      }
      const existing = articles[index];
      if (!existing) {
        return err('NOT_FOUND', 'Article not found');
      }
      if (existing.version !== parsed.data.version) {
        return err('CONFLICT', 'Article version conflict');
      }
      const nowIso = new Date(nowFn()).toISOString();
      const nextSlug =
        parsed.data.slug !== undefined ? ensureUniqueSlug(parsed.data.slug, existing.id) : existing.slug;
      const updated: Article = {
        ...existing,
        slug: nextSlug,
        title: parsed.data.title ?? existing.title,
        summary: parsed.data.summary ?? existing.summary,
        body: parsed.data.body ?? existing.body,
        categorySlug: parsed.data.categorySlug ?? existing.categorySlug,
        tags: parsed.data.tags ? [...parsed.data.tags] : existing.tags,
        coverUrl: parsed.data.coverUrl ?? existing.coverUrl,
        coverAlt: parsed.data.coverAlt ?? existing.coverAlt,
        sourceName: parsed.data.sourceName ?? existing.sourceName,
        sourceUrl: parsed.data.sourceUrl ?? existing.sourceUrl,
        authorName: parsed.data.authorName ?? existing.authorName,
        status: parsed.data.status ?? existing.status,
        featured: parsed.data.featured ?? existing.featured,
        publishedAt: parsed.data.publishedAt ?? existing.publishedAt,
        updatedAt: nowIso,
        version: existing.version + 1,
      };
      articles[index] = updated;
      return ok(articleSchema, updated);
    },

    async adminPublish(payload, idToken) {
      const authError = requireAuth(idToken);
      if (authError) {
        return authError;
      }
      const existing = articles.find((item) => item.id === payload.id);
      if (!existing) {
        return err('NOT_FOUND', 'Article not found');
      }
      if (existing.version !== payload.version) {
        return err('CONFLICT', 'Article version conflict');
      }
      const nowIso = new Date(nowFn()).toISOString();
      const publishedAt = payload.publishedAt ?? nowIso;
      const index = articles.findIndex((item) => item.id === existing.id);
      const updated: Article = {
        ...existing,
        status: 'published',
        publishedAt,
        updatedAt: nowIso,
        version: existing.version + 1,
      };
      articles[index] = updated;
      return ok(articleSchema, updated);
    },

    async adminUnpublish(payload, idToken) {
      const authError = requireAuth(idToken);
      if (authError) {
        return authError;
      }
      const existing = articles.find((item) => item.id === payload.id);
      if (!existing) {
        return err('NOT_FOUND', 'Article not found');
      }
      if (existing.version !== payload.version) {
        return err('CONFLICT', 'Article version conflict');
      }
      const nowIso = new Date(nowFn()).toISOString();
      const index = articles.findIndex((item) => item.id === existing.id);
      const updated: Article = {
        ...existing,
        status: 'draft',
        updatedAt: nowIso,
        version: existing.version + 1,
      };
      articles[index] = updated;
      return ok(articleSchema, updated);
    },
  };
}

export function createHttpNewsApiClient(options: {
  apiUrl: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): NewsApiClient {
  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 20000;
  const baseUrl = options.apiUrl.trim();

  function buildGetUrl(
    action: string,
    params: Record<string, string | number | undefined>,
  ): string {
    const search = new URLSearchParams();
    search.set('action', action);
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) {
        search.set(key, String(value));
      }
    }
    const separator = baseUrl.includes('?') ? '&' : '?';
    return `${baseUrl}${separator}${search.toString()}`;
  }

  async function requestGet<T>(
    action: string,
    params: Record<string, string | number | undefined>,
    dataSchema: z.ZodType<T, z.ZodTypeDef, unknown>,
  ): Promise<ApiResponse<T>> {
    const requestUrl = buildGetUrl(action, params);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchFn(requestUrl, {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
      });
      const rawText = await response.text();
      const parsedJson = JSON.parse(rawText) as unknown;
      const envelope = apiResponseSchema(dataSchema).safeParse(parsedJson);
      if (!envelope.success) {
        return err('INTERNAL', 'Invalid API response envelope');
      }
      return envelope.data as ApiResponse<T>;
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        return err('BUSY', 'Request timed out');
      }
      return err('INTERNAL', error instanceof Error ? error.message : 'Network error');
    } finally {
      clearTimeout(timer);
    }
  }

  async function requestPost<T>(
    action: string,
    payload: unknown,
    dataSchema: z.ZodType<T, z.ZodTypeDef, unknown>,
    idToken?: string,
  ): Promise<ApiResponse<T>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const bodyObj: Record<string, unknown> = { action };
      if (idToken !== undefined) {
        bodyObj.idToken = idToken;
      }
      if (payload !== undefined) {
        bodyObj.payload = payload;
      }
      const response = await fetchFn(baseUrl, {
        method: 'POST',
        redirect: 'follow',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        body: JSON.stringify(bodyObj),
        signal: controller.signal,
      });
      const rawText = await response.text();
      const parsedJson = JSON.parse(rawText) as unknown;
      const envelope = apiResponseSchema(dataSchema).safeParse(parsedJson);
      if (!envelope.success) {
        return err('INTERNAL', 'Invalid API response envelope');
      }
      return envelope.data as ApiResponse<T>;
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        return err('BUSY', 'Request timed out');
      }
      return err('INTERNAL', error instanceof Error ? error.message : 'Network error');
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    getHealth() {
      return requestGet('health', {}, healthDataSchema);
    },
    getHome() {
      return requestGet('home', {}, homeDataSchema);
    },
    getList(query = {}) {
      return requestGet(
        'list',
        {
          category: query.category,
          q: query.q,
          page: query.page,
          pageSize: query.pageSize,
        },
        listDataSchema,
      );
    },
    getArticle(query) {
      return requestGet('article', { slug: query.slug }, articleDataSchema);
    },
    getCategories() {
      return requestGet('categories', {}, categoriesDataSchema);
    },
    getFeed(query = {}) {
      return requestGet('feed', { page: query.page, pageSize: query.pageSize }, feedDataSchema);
    },
    adminLogin(idToken) {
      return requestPost('admin.login', undefined, adminSessionDataSchema, idToken);
    },
    adminSession() {
      return requestPost('admin.session', undefined, adminSessionDataSchema);
    },
    adminLogout() {
      return requestPost('admin.logout', undefined, adminLogoutDataSchema);
    },
    adminList(query = {}, idToken) {
      return requestPost('admin.list', query, adminListDataSchema, idToken);
    },
    adminGet(id, idToken) {
      return requestPost('admin.get', { id }, articleSchema, idToken);
    },
    adminCreate(payload, idToken) {
      return requestPost('admin.create', payload, articleSchema, idToken);
    },
    adminUpdate(payload, idToken) {
      return requestPost('admin.update', payload, articleSchema, idToken);
    },
    adminPublish(payload, idToken) {
      return requestPost('admin.publish', payload, articleSchema, idToken);
    },
    adminUnpublish(payload, idToken) {
      return requestPost('admin.unpublish', payload, articleSchema, idToken);
    },
  };
}

export function createNewsApiClient(options: CreateNewsApiClientOptions = {}): NewsApiClient {
  const apiUrl = options.apiUrl ?? '';
  if (apiUrl.trim().length === 0) {
    return createMockNewsApiClient({
      now: options.now,
      seedArticles: options.seedArticles,
      seedCategories: options.seedCategories,
    });
  }
  return createHttpNewsApiClient({
    apiUrl,
    fetchImpl: options.fetchImpl,
    timeoutMs: options.timeoutMs,
  });
}
