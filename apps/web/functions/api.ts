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
  DEVTHINGS_CACHE_KV?: KVNamespaceLike;
  CACHE_PURGE_SECRET?: string;
  SESSION_JWT_SECRET?: string;
  SESSION_TTL_SECONDS?: string;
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
export const SESSION_COOKIE_NAME = 'admin_session';
export const DEFAULT_SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

const CACHEABLE_ACTIONS = new Set(['home', 'list', 'article', 'categories', 'feed']);
const AUTHENTICATED_ADMIN_ACTIONS = new Set([
  'admin.session',
  'admin.list',
  'admin.get',
  'admin.create',
  'admin.update',
  'admin.publish',
  'admin.unpublish',
]);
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

function errorJsonResponse(
  code: string,
  message: string,
  status: number,
  extraHeaders: Record<string, string> = {},
): Response {
  return jsonResponse(JSON.stringify({ ok: false, error: { code, message } }), status, {
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
}

function parseCookie(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) {
    return null;
  }
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) {
      continue;
    }
    const key = part.slice(0, eqIdx).trim();
    if (key === name) {
      const val = part.slice(eqIdx + 1).trim();
      return val.length > 0 ? val : null;
    }
  }
  return null;
}

function buildSessionCookie(token: string, maxAgeSeconds: number, isSecure: boolean): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${token}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/api',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isSecure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

function buildClearSessionCookie(isSecure: boolean): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/api',
    'Max-Age=0',
  ];
  if (isSecure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

function decodeBase64UrlBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function verifyEdgeJwt(token: string, secret: string, nowMs: number): Promise<boolean> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    return false;
  }
  const [headerB64, payloadB64, sigB64] = parts as [string, string, string];
  if (!headerB64 || !payloadB64 || !sigB64) {
    return false;
  }

  try {
    const header = JSON.parse(new TextDecoder().decode(decodeBase64UrlBytes(headerB64))) as {
      alg?: unknown;
      typ?: unknown;
    };
    if (header.alg !== 'HS256' || (header.typ !== undefined && header.typ !== 'JWT')) {
      return false;
    }

    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    const sigBytes = decodeBase64UrlBytes(sigB64);
    const dataBytes = encoder.encode(`${headerB64}.${payloadB64}`);
    const validSig = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes.buffer.slice(sigBytes.byteOffset, sigBytes.byteOffset + sigBytes.byteLength) as ArrayBuffer,
      dataBytes.buffer.slice(dataBytes.byteOffset, dataBytes.byteOffset + dataBytes.byteLength) as ArrayBuffer,
    );
    if (!validSig) {
      return false;
    }

    const claims = JSON.parse(new TextDecoder().decode(decodeBase64UrlBytes(payloadB64))) as {
      iss?: unknown;
      aud?: unknown;
      sub?: unknown;
      exp?: unknown;
    };
    if (
      claims.iss !== 'news-admin' ||
      claims.aud !== 'news-admin' ||
      typeof claims.sub !== 'string' ||
      !claims.sub.trim() ||
      typeof claims.exp !== 'number'
    ) {
      return false;
    }
    return claims.exp * 1000 > nowMs;
  } catch {
    return false;
  }
}

function getSessionMaxAgeSeconds(env: ApiEnv, expiresAt: unknown, nowMs: number): number {
  const configured = Number(env.SESSION_TTL_SECONDS?.trim() ?? '');
  if (Number.isInteger(configured) && configured > 0) {
    return configured;
  }
  if (typeof expiresAt === 'string') {
    const expMs = Date.parse(expiresAt);
    if (Number.isFinite(expMs)) {
      const diff = Math.floor((expMs - nowMs) / 1000);
      if (diff > 0) {
        return diff;
      }
    }
  }
  return DEFAULT_SESSION_TTL_SECONDS;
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

    const version = await readCacheVersion(env.DEVTHINGS_CACHE_KV);
    const normalizedParams = normalizeSearchParams(requestUrl.searchParams);
    const cacheKey = new Request(
      `https://cache.internal/v/${encodeURIComponent(version)}?${normalizedParams.toString()}`,
      { method: 'GET' },
    );

    const cached = await cache.match(cacheKey);
    if (cached) {
      const cachedText = await cached.text();
      return jsonResponse(cachedText, cached.status, {
        'Cache-Control': 'public, max-age=0, must-revalidate',
        'X-Cache': 'HIT',
      });
    }

    const upstreamRes = await fetchFn(upstreamUrl.toString(), {
      method: 'GET',
      redirect: 'follow',
    });
    const rawText = await upstreamRes.text();
    const parsed = tryParseJson(rawText);
    const isValidOkResponse = upstreamRes.ok && parsed?.ok === true;

    if (isValidOkResponse) {
      const edgeTtl = env.DEVTHINGS_CACHE_KV ? KV_EDGE_TTL_SECONDS : FALLBACK_EDGE_TTL_SECONDS;
      const edgeResponse = jsonResponse(rawText, 200, {
        'Cache-Control': `public, s-maxage=${edgeTtl}, stale-while-revalidate=60`,
      });
      context.waitUntil(cache.put(cacheKey, edgeResponse));
    }

    return jsonResponse(rawText, upstreamRes.status, {
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'X-Cache': isValidOkResponse ? 'MISS' : 'BYPASS',
    });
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
      const nextVersion = await bumpCacheVersion(env.DEVTHINGS_CACHE_KV, nowFn);
      return jsonResponse(
        JSON.stringify({ ok: true, data: { version: nextVersion ?? '0' } }),
        200,
        { 'Cache-Control': 'no-store' },
      );
    }

    const requestUrl = new URL(request.url);
    const isSecure = requestUrl.protocol === 'https:';
    const originHeader = request.headers.get('Origin');
    if (originHeader && originHeader !== requestUrl.origin) {
      return errorJsonResponse('UNAUTHORIZED', 'Cross-origin request blocked', 403);
    }

    if (action === 'admin.logout') {
      return jsonResponse(
        JSON.stringify({ ok: true, data: { loggedOut: true } }),
        200,
        {
          'Cache-Control': 'no-store',
          'Set-Cookie': buildClearSessionCookie(isSecure),
        },
      );
    }

    const gasApiUrl = env.GAS_API_URL?.trim();
    if (!gasApiUrl) {
      return errorJsonResponse('INTERNAL', 'GAS_API_URL is not configured', 500);
    }

    let forwardBody = rawBody;
    const hasExplicitIdToken =
      typeof parsedBody?.idToken === 'string' && parsedBody.idToken.trim().length > 0;

    if (AUTHENTICATED_ADMIN_ACTIONS.has(action) && !hasExplicitIdToken) {
      const sessionCookie = parseCookie(request.headers.get('Cookie'), SESSION_COOKIE_NAME);
      if (!sessionCookie) {
        return errorJsonResponse('UNAUTHORIZED', 'Missing admin session', 401);
      }
      const jwtSecret = env.SESSION_JWT_SECRET?.trim();
      if (jwtSecret) {
        const valid = await verifyEdgeJwt(sessionCookie, jwtSecret, nowFn());
        if (!valid) {
          return errorJsonResponse('UNAUTHORIZED', 'Invalid or expired admin session', 401, {
            'Set-Cookie': buildClearSessionCookie(isSecure),
          });
        }
      }
      forwardBody = JSON.stringify({
        ...(parsedBody ?? {}),
        sessionToken: sessionCookie,
      });
    }

    const upstreamRes = await fetchFn(gasApiUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: forwardBody,
    });
    const rawText = await upstreamRes.text();
    const parsedResponse = tryParseJson(rawText);

    if (MUTATING_ADMIN_ACTIONS.has(action) && upstreamRes.ok && parsedResponse?.ok === true) {
      context.waitUntil(bumpCacheVersion(env.DEVTHINGS_CACHE_KV, nowFn));
    }

    const responseHeaders: Record<string, string> = {
      'Cache-Control': 'no-store',
    };

    if (action === 'admin.login' && upstreamRes.ok && parsedResponse?.ok === true) {
      const data = parsedResponse.data as Record<string, unknown> | undefined;
      const sessionToken =
        data && typeof data.sessionToken === 'string' ? data.sessionToken.trim() : '';
      if (sessionToken) {
        const maxAge = getSessionMaxAgeSeconds(env, data?.expiresAt, nowFn());
        responseHeaders['Set-Cookie'] = buildSessionCookie(sessionToken, maxAge, isSecure);
        const sanitizedData = { ...data };
        delete sanitizedData.sessionToken;
        return jsonResponse(
          JSON.stringify({ ok: true, data: sanitizedData }),
          upstreamRes.status,
          responseHeaders,
        );
      }
    }

    if (
      AUTHENTICATED_ADMIN_ACTIONS.has(action) &&
      parsedResponse?.ok === false &&
      (parsedResponse.error as { code?: unknown } | undefined)?.code === 'UNAUTHORIZED'
    ) {
      responseHeaders['Set-Cookie'] = buildClearSessionCookie(isSecure);
    }

    return jsonResponse(rawText, upstreamRes.status, responseHeaders);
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
