import {
  adminGetInputSchema,
  adminListQuerySchema,
  adminPublishInputSchema,
  adminUnpublishInputSchema,
  articleSchema,
  createArticleInputSchema,
  isPublicArticle,
  slugify,
  updateArticleInputSchema,
  type AdminListData,
  type Article,
} from '@news/shared';
import type { AuthDependencies } from '../auth.js';
import { markSiteDirty } from '../deployHook.js';
import {
  findArticleWithRow,
  insertArticle,
  listAllArticles,
  updateArticleAtRow,
} from '../repo/newsRepo.js';
import { withScriptLock } from '../repo/sheets.js';
import { ApiHandlerError, type HandlerDependencies } from './publicHandlers.js';

export interface AdminDependencies extends HandlerDependencies, AuthDependencies {
  generateId?: () => string;
}

function generateUuid(deps?: AdminDependencies): string {
  if (deps?.generateId) {
    return deps.generateId();
  }
  if (typeof Utilities !== 'undefined' && typeof Utilities.getUuid === 'function') {
    return Utilities.getUuid();
  }
  return crypto.randomUUID();
}

function runWithLock<T>(fn: () => T, deps?: AdminDependencies): T {
  try {
    return withScriptLock(fn, deps);
  } catch (error) {
    if (error instanceof Error && error.message === 'LOCK_BUSY') {
      throw new ApiHandlerError('BUSY', 'Another edit is in progress. Please try again.');
    }
    throw error;
  }
}

export function handleAdminList(payload: unknown, deps?: AdminDependencies): AdminListData {
  const query = adminListQuerySchema.parse(payload ?? {});
  let items = listAllArticles(deps).sort(
    (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
  );

  if (query.status) {
    items = items.filter((article) => article.status === query.status);
  }
  if (query.q) {
    const qLower = query.q.toLowerCase();
    items = items.filter(
      (article) =>
        article.title.toLowerCase().includes(qLower) ||
        article.summary.toLowerCase().includes(qLower) ||
        article.slug.toLowerCase().includes(qLower),
    );
  }

  const total = items.length;
  const start = (query.page - 1) * query.pageSize;
  return {
    items: items.slice(start, start + query.pageSize),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

export function handleAdminGet(payload: unknown, deps?: AdminDependencies): Article {
  const { id } = adminGetInputSchema.parse(payload);
  const found = findArticleWithRow(id, deps);
  if (!found) {
    throw new ApiHandlerError('NOT_FOUND', `Article "${id}" not found`);
  }
  return found.article;
}

export function handleAdminCreate(payload: unknown, deps?: AdminDependencies): Article {
  const input = createArticleInputSchema.parse(payload);
  const resolvedSlug = slugify(input.slug && input.slug.length > 0 ? input.slug : input.title);
  if (!resolvedSlug) {
    throw new ApiHandlerError('BAD_REQUEST', 'Slug cannot be empty');
  }

  return runWithLock(() => {
    const existing = listAllArticles(deps);
    if (existing.some((item) => item.slug === resolvedSlug)) {
      throw new ApiHandlerError('CONFLICT', `Slug "${resolvedSlug}" is already in use`);
    }

    const nowIso = new Date(deps?.now ? deps.now() : Date.now()).toISOString();
    const created = articleSchema.parse({
      ...input,
      id: generateUuid(deps),
      slug: resolvedSlug,
      createdAt: nowIso,
      updatedAt: nowIso,
      version: 1,
    });

    const inserted = insertArticle(created, deps);
    if (isPublicArticle(inserted, deps?.now ? deps.now() : Date.now())) {
      markSiteDirty(deps);
    }
    return inserted;
  }, deps);
}

export function handleAdminUpdate(payload: unknown, deps?: AdminDependencies): Article {
  const input = updateArticleInputSchema.parse(payload);

  return runWithLock(() => {
    const found = findArticleWithRow(input.id, deps);
    if (!found) {
      throw new ApiHandlerError('NOT_FOUND', `Article "${input.id}" not found`);
    }
    const { article: existing, rowNumber } = found;
    if (existing.version !== input.version) {
      throw new ApiHandlerError(
        'CONFLICT',
        'Article has been modified by another editor. Reload and try again.',
      );
    }

    let nextSlug = existing.slug;
    if (input.slug !== undefined) {
      const normalized = slugify(input.slug);
      if (!normalized) {
        throw new ApiHandlerError('BAD_REQUEST', 'Slug cannot be empty');
      }
      if (normalized !== existing.slug) {
        if (existing.status === 'published') {
          throw new ApiHandlerError('CONFLICT', 'Cannot change slug of a published article');
        }
        const others = listAllArticles(deps);
        if (others.some((item) => item.id !== existing.id && item.slug === normalized)) {
          throw new ApiHandlerError('CONFLICT', `Slug "${normalized}" is already in use`);
        }
        nextSlug = normalized;
      }
    }

    const nowIso = new Date(deps?.now ? deps.now() : Date.now()).toISOString();
    const definedUpdates = Object.fromEntries(
      Object.entries(input).filter(([, value]) => value !== undefined),
    );
    const updated = articleSchema.parse({
      ...existing,
      ...definedUpdates,
      slug: nextSlug,
      updatedAt: nowIso,
      version: existing.version + 1,
    });

    const saved = updateArticleAtRow(rowNumber, updated, deps);
    const nowMs = deps?.now ? deps.now() : Date.now();
    if (isPublicArticle(existing, nowMs) || isPublicArticle(saved, nowMs)) {
      markSiteDirty(deps);
    }
    return saved;
  }, deps);
}

export function handleAdminPublish(payload: unknown, deps?: AdminDependencies): Article {
  const input = adminPublishInputSchema.parse(payload);

  return runWithLock(() => {
    const found = findArticleWithRow(input.id, deps);
    if (!found) {
      throw new ApiHandlerError('NOT_FOUND', `Article "${input.id}" not found`);
    }
    const { article: existing, rowNumber } = found;
    if (existing.version !== input.version) {
      throw new ApiHandlerError(
        'CONFLICT',
        'Article has been modified by another editor. Reload and try again.',
      );
    }

    const nowMs = deps?.now ? deps.now() : Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const published = articleSchema.parse({
      ...existing,
      status: 'published',
      publishedAt: input.publishedAt ?? nowIso,
      updatedAt: nowIso,
      version: existing.version + 1,
    });

    const saved = updateArticleAtRow(rowNumber, published, deps);
    if (isPublicArticle(saved, nowMs)) {
      markSiteDirty(deps);
    }
    return saved;
  }, deps);
}

export function handleAdminUnpublish(payload: unknown, deps?: AdminDependencies): Article {
  const input = adminUnpublishInputSchema.parse(payload);

  return runWithLock(() => {
    const found = findArticleWithRow(input.id, deps);
    if (!found) {
      throw new ApiHandlerError('NOT_FOUND', `Article "${input.id}" not found`);
    }
    const { article: existing, rowNumber } = found;
    if (existing.version !== input.version) {
      throw new ApiHandlerError(
        'CONFLICT',
        'Article has been modified by another editor. Reload and try again.',
      );
    }

    const nowIso = new Date(deps?.now ? deps.now() : Date.now()).toISOString();
    const unpublished = articleSchema.parse({
      ...existing,
      status: 'draft',
      updatedAt: nowIso,
      version: existing.version + 1,
    });

    const saved = updateArticleAtRow(rowNumber, unpublished, deps);
    if (existing.status === 'published') {
      markSiteDirty(deps);
    }
    return saved;
  }, deps);
}
