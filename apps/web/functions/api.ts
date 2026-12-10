export interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
}

export interface CacheLike {
  match(request: Request | string): Promise<Response | undefined>;
  put(request: Request | string, response: Response): Promise<void>;
}

export interface ApiEnv {
  GAS_API_URL?: string;
  NEWS_CACHE_KV?: KVNamespaceLike;
  CACHE_PURGE_SECRET?: string;
}

export interface PagesContext {
  request: Request;
  env: ApiEnv;
  waitUntil(promise: Promise<unknown>): void;
}

export interface ApiProxyDependencies {
  cache?: CacheLike;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

export const CACHE_VERSION_KEY = 'CACHE_VERSION';
export const KV_EDGE_TTL_SECONDS = 300;
export const FALLBACK_EDGE_TTL_SECONDS = 60;
export const STALE_EDGE_TTL_SECONDS = 3600;
const CACHED_AT_HEADER = 'X-Cached-At';

const CACHEABLE_ACTIONS = new Set(['home', 'list', 'article', 'categories', 'feed']);
const MUTATING_ADMIN_ACTIONS = new Set([
  'admin.create',
  'admin.update',
  'admin.publish',
  'admin.unpublish',
]);

function jsonResponse(
  body: string,
  status: number,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
  });
}

function errorJsonResponse(code: string, message: string, status: number): Response {
  return jsonResponse(JSON.stringify({ ok: false, error: { code, message } }), status, {
    'Cache-Control': 'no-store',
  });
}

function getDefaultCache(): CacheLike | undefined {
  const cachesGlobal = (globalThis as { caches?: { default?: CacheLike } }).caches;
  return cachesGlobal?.default;
}

function normalizeSearchParams(searchParams: URLSearchParams): URLSearchParams {
  const entries = Array.from(searchParams.entries())
    .filter(([, value]) => value.length > 0)
    .sort(([aKey, aVal], [bKey, bVal]) => {
      if (aKey !== bKey) {
        return aKey.localeCompare(bKey);
      }
      return aVal.localeCompare(bVal);
    });

  const normalized = new URLSearchParams();
  for (const [key, value] of entries) {
    normalized.append(key, value);
  }
  return normalized;
}

async function readCacheVersion(kv?: KVNamespaceLike): Promise<string> {
  if (!kv) {
    return '0';
  }
  try {
    const version = await kv.get(CACHE_VERSION_KEY);
    return version && version.trim().length > 0 ? version.trim() : '1';
  } catch {
    return '0';
  }
}

async function bumpCacheVersion(kv: KVNamespaceLike | undefined, now: () => number): Promise<string | null> {
  if (!kv) {
    return null;
  }
  const nextVersion = String(now());
  try {
    await kv.put(CACHE_VERSION_KEY, nextVersion);
    return nextVersion;
  } catch {
    return null;
  }
}

function tryParseJson(rawText: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(rawText) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function createApiProxy(deps: ApiProxyDependencies = {}) {
  const fetchFn = deps.fetchImpl ?? fetch;
  const nowFn = deps.now ?? (() => Date.now());

  async function handleGet(context: PagesContext): Promise<Response> {
    const { request, env } = context;
    const gasApiUrl = env.GAS_API_URL?.trim();
    if (!gasApiUrl) {
      return errorJsonResponse('INTERNAL', 'GAS_API_URL is not configured', 500);
    }

    const requestUrl = new URL(request.url);
    const action = requestUrl.searchParams.get('action')?.trim() ?? '';
    const upstreamUrl = new URL(gasApiUrl);
    for (const [key, value] of requestUrl.searchParams.entries()) {
      upstreamUrl.searchParams.append(key, value);
    }

    const cache = deps.cache ?? getDefaultCache();
    if (!CACHEABLE_ACTIONS.has(action) || !cache) {
      const upstreamRes = await fetchFn(upstreamUrl.toString(), {
        method: 'GET',
        redirect: 'follow',
      });
      const rawText = await upstreamRes.text();
      return jsonResponse(rawText, upstreamRes.status, {
        'Cache-Control': 'no-store',
        'X-Cache': 'BYPASS',
      });
    }

    const version = await readCacheVersion(env.NEWS_CACHE_KV);
    const normalizedParams = normalizeSearchParams(requestUrl.searchParams);
    const cacheKey = new Request(
      `https://cache.internal/v/${encodeURIComponent(version)}?${normalizedParams.toString()}`,
      { method: 'GET' },
    );

    const cached = await cache.match(cacheKey);
    if (cached) {
      const cachedText = await cached.text();
      const freshTtlMs = (env.NEWS_CACHE_KV ? KV_EDGE_TTL_SECONDS : FALLBACK_EDGE_TTL_SECONDS) * 1000;
      const cachedAt = Number(cached.headers.get(CACHED_AT_HEADER) ?? 0);
      const isStale = cachedAt > 0 && nowFn() - cachedAt > freshTtlMs;

      if (isStale) {
        context.waitUntil(fetchAndCache());
      }

      return jsonResponse(cachedText, cached.status, {
        'Cache-Control': 'public, max-age=0, must-revalidate',
        'X-Cache': isStale ? 'STALE' : 'HIT',
      });
    }

    return fetchAndCache();

    async function fetchAndCache(): Promise<Response> {
      const upstreamRes = await fetchFn(upstreamUrl.toString(), {
        method: 'GET',
        redirect: 'follow',
      });
      const rawText = await upstreamRes.text();
      const parsed = tryParseJson(rawText);
      const isValidOkResponse = upstreamRes.ok && parsed?.ok === true;

      if (isValidOkResponse && cache) {
        const edgeResponse = jsonResponse(rawText, 200, {
          'Cache-Control': `public, s-maxage=${STALE_EDGE_TTL_SECONDS}`,
          [CACHED_AT_HEADER]: String(nowFn()),
        });
        context.waitUntil(cache.put(cacheKey, edgeResponse));
      }

      return jsonResponse(rawText, upstreamRes.status, {
        'Cache-Control': 'public, max-age=0, must-revalidate',
        'X-Cache': isValidOkResponse ? 'MISS' : 'BYPASS',
      });
    }
  }

  async function handlePost(context: PagesContext): Promise<Response> {
    const { request, env } = context;
    const rawBody = await request.text();
    const parsedBody = tryParseJson(rawBody);
    const action = typeof parsedBody?.action === 'string' ? parsedBody.action.trim() : '';

    if (action === 'cache.purge') {
      const expectedSecret = env.CACHE_PURGE_SECRET?.trim();
      const providedSecret = request.headers.get('X-Cache-Purge-Secret')?.trim();
      if (!expectedSecret || !providedSecret || providedSecret !== expectedSecret) {
        return errorJsonResponse('UNAUTHORIZED', 'Invalid cache purge secret', 401);
      }
      const nextVersion = await bumpCacheVersion(env.NEWS_CACHE_KV, nowFn);
      return jsonResponse(
        JSON.stringify({ ok: true, data: { version: nextVersion ?? '0' } }),
        200,
        { 'Cache-Control': 'no-store' },
      );
    }

    const gasApiUrl = env.GAS_API_URL?.trim();
    if (!gasApiUrl) {
      return errorJsonResponse('INTERNAL', 'GAS_API_URL is not configured', 500);
    }

    const upstreamRes = await fetchFn(gasApiUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: rawBody,
    });
    const rawText = await upstreamRes.text();
    const parsedResponse = tryParseJson(rawText);

    if (MUTATING_ADMIN_ACTIONS.has(action) && upstreamRes.ok && parsedResponse?.ok === true) {
      context.waitUntil(bumpCacheVersion(env.NEWS_CACHE_KV, nowFn));
    }

    return jsonResponse(rawText, upstreamRes.status, {
      'Cache-Control': 'no-store',
    });
  }

  return { handleGet, handlePost };
}

const defaultProxy = createApiProxy();

export async function onRequestGet(context: PagesContext): Promise<Response> {
  return defaultProxy.handleGet(context);
}

export async function onRequestPost(context: PagesContext): Promise<Response> {
  return defaultProxy.handlePost(context);
}
