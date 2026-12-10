import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  CACHE_VERSION_KEY,
  createApiProxy,
  SESSION_COOKIE_NAME,
  type ApiEnv,
  type CacheLike,
  type KVNamespaceLike,
  type PagesContext,
} from './api';

function signTestJwt(
  claims: Record<string, unknown>,
  secret: string,
): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const sig = createHmac('sha256', secret).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${sig}`;
}

function createMemoryCache(): CacheLike {
  const store = new Map<string, Response>();
  return {
    async match(request) {
      const key = typeof request === 'string' ? request : request.url;
      const found = store.get(key);
      return found ? found.clone() : undefined;
    },
    async put(request, response) {
      const key = typeof request === 'string' ? request : request.url;
      store.set(key, response.clone());
    },
  };
}

function createMemoryKv(initial: Record<string, string> = {}): KVNamespaceLike {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    async get(key) {
      return store.get(key) ?? null;
    },
    async put(key, value) {
      store.set(key, value);
    },
  };
}

function createContext(request: Request, env: ApiEnv): {
  context: PagesContext;
  flushWaitUntil: () => Promise<void>;
} {
  const pending: Promise<unknown>[] = [];
  return {
    context: {
      request,
      env,
      waitUntil(promise) {
        pending.push(promise);
      },
    },
    async flushWaitUntil() {
      await Promise.all(pending);
    },
  };
}

describe('Cloudflare Pages /api proxy', () => {
  it('caches ok:true GET responses and serves subsequent hits from edge cache', async () => {
    let upstreamCalls = 0;
    const cache = createMemoryCache();
    const kv = createMemoryKv({ [CACHE_VERSION_KEY]: '100' });
    const proxy = createApiProxy({
      cache,
      fetchImpl: async () => {
        upstreamCalls += 1;
        return new Response(JSON.stringify({ ok: true, data: { call: upstreamCalls } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    });

    const env: ApiEnv = { GAS_API_URL: 'https://script.google.com/macros/s/test/exec', DEVTHINGS_CACHE_KV: kv };

    const first = createContext(new Request('https://news.example.com/api?action=home'), env);
    const res1 = await proxy.handleGet(first.context);
    await first.flushWaitUntil();

    expect(res1.headers.get('X-Cache')).toBe('MISS');
    expect(await res1.json()).toEqual({ ok: true, data: { call: 1 } });
    expect(upstreamCalls).toBe(1);

    const second = createContext(new Request('https://news.example.com/api?action=home'), env);
    const res2 = await proxy.handleGet(second.context);

    expect(res2.headers.get('X-Cache')).toBe('HIT');
    expect(await res2.json()).toEqual({ ok: true, data: { call: 1 } });
    expect(upstreamCalls).toBe(1);
  });

  it('does not cache GAS error responses (ok:false)', async () => {
    let upstreamCalls = 0;
    const cache = createMemoryCache();
    const proxy = createApiProxy({
      cache,
      fetchImpl: async () => {
        upstreamCalls += 1;
        if (upstreamCalls === 1) {
          return new Response(JSON.stringify({ ok: false, error: { code: 'BUSY', message: 'busy' } }), {
            status: 200,
          });
        }
        return new Response(JSON.stringify({ ok: true, data: { recovered: true } }), { status: 200 });
      },
    });

    const env: ApiEnv = { GAS_API_URL: 'https://script.google.com/macros/s/test/exec' };

    const first = createContext(new Request('https://news.example.com/api?action=home'), env);
    const res1 = await proxy.handleGet(first.context);
    await first.flushWaitUntil();
    expect(res1.headers.get('X-Cache')).toBe('BYPASS');

    const second = createContext(new Request('https://news.example.com/api?action=home'), env);
    const res2 = await proxy.handleGet(second.context);
    await second.flushWaitUntil();
    expect(res2.headers.get('X-Cache')).toBe('MISS');
    expect(await res2.json()).toEqual({ ok: true, data: { recovered: true } });
    expect(upstreamCalls).toBe(2);
  });

  it('bypasses cache for health checks', async () => {
    let upstreamCalls = 0;
    const proxy = createApiProxy({
      cache: createMemoryCache(),
      fetchImpl: async () => {
        upstreamCalls += 1;
        return new Response(JSON.stringify({ ok: true, data: { time: 'now' } }), { status: 200 });
      },
    });

    const env: ApiEnv = { GAS_API_URL: 'https://script.google.com/macros/s/test/exec' };
    const ctx1 = createContext(new Request('https://news.example.com/api?action=health'), env);
    const res1 = await proxy.handleGet(ctx1.context);
    expect(res1.headers.get('X-Cache')).toBe('BYPASS');

    const ctx2 = createContext(new Request('https://news.example.com/api?action=health'), env);
    await proxy.handleGet(ctx2.context);
    expect(upstreamCalls).toBe(2);
  });

  it('bumps CACHE_VERSION after successful admin mutations so subsequent reads fetch fresh data', async () => {
    let articleTitle = 'Original Title';
    let tick = 200;
    const cache = createMemoryCache();
    const kv = createMemoryKv({ [CACHE_VERSION_KEY]: '100' });

    const proxy = createApiProxy({
      cache,
      now: () => {
        tick += 1;
        return tick;
      },
      fetchImpl: async (_url, init) => {
        if (init?.method === 'POST') {
          articleTitle = 'Updated Title';
          return new Response(JSON.stringify({ ok: true, data: { title: articleTitle } }), {
            status: 200,
          });
        }
        return new Response(JSON.stringify({ ok: true, data: { title: articleTitle } }), {
          status: 200,
        });
      },
    });

    const env: ApiEnv = { GAS_API_URL: 'https://script.google.com/macros/s/test/exec', DEVTHINGS_CACHE_KV: kv };

    // Warm cache
    const read1 = createContext(new Request('https://news.example.com/api?action=home'), env);
    await proxy.handleGet(read1.context);
    await read1.flushWaitUntil();

    // Admin publish mutation
    const write = createContext(
      new Request('https://news.example.com/api', {
        method: 'POST',
        body: JSON.stringify({ action: 'admin.publish', idToken: 'tok', payload: { id: '1', version: 1 } }),
      }),
      env,
    );
    const writeRes = await proxy.handlePost(write.context);
    await write.flushWaitUntil();
    expect(writeRes.status).toBe(200);

    // Subsequent read must miss old cache and return updated title
    const read2 = createContext(new Request('https://news.example.com/api?action=home'), env);
    const res2 = await proxy.handleGet(read2.context);
    await read2.flushWaitUntil();

    expect(res2.headers.get('X-Cache')).toBe('MISS');
    expect(await res2.json()).toEqual({ ok: true, data: { title: 'Updated Title' } });
  });

  it('does not bump CACHE_VERSION when admin mutation fails', async () => {
    const kv = createMemoryKv({ [CACHE_VERSION_KEY]: '100' });
    const proxy = createApiProxy({
      cache: createMemoryCache(),
      now: () => 999,
      fetchImpl: async () =>
        new Response(JSON.stringify({ ok: false, error: { code: 'CONFLICT', message: 'stale' } }), {
          status: 200,
        }),
    });

    const env: ApiEnv = { GAS_API_URL: 'https://script.google.com/macros/s/test/exec', DEVTHINGS_CACHE_KV: kv };
    const write = createContext(
      new Request('https://news.example.com/api', {
        method: 'POST',
        body: JSON.stringify({ action: 'admin.update', idToken: 'tok', payload: { id: '1', version: 1 } }),
      }),
      env,
    );
    await proxy.handlePost(write.context);
    await write.flushWaitUntil();

    expect(await kv.get(CACHE_VERSION_KEY)).toBe('100');
  });

  it('validates X-Cache-Purge-Secret for cache.purge requests', async () => {
    const kv = createMemoryKv({ [CACHE_VERSION_KEY]: '100' });
    const proxy = createApiProxy({
      cache: createMemoryCache(),
      now: () => 555,
    });
    const env: ApiEnv = {
      DEVTHINGS_CACHE_KV: kv,
      CACHE_PURGE_SECRET: 'super-secret',
    };

    const unauthorized = createContext(
      new Request('https://news.example.com/api', {
        method: 'POST',
        headers: { 'X-Cache-Purge-Secret': 'wrong' },
        body: JSON.stringify({ action: 'cache.purge' }),
      }),
      env,
    );
    const unauthRes = await proxy.handlePost(unauthorized.context);
    expect(unauthRes.status).toBe(401);
    expect(await kv.get(CACHE_VERSION_KEY)).toBe('100');

    const authorized = createContext(
      new Request('https://news.example.com/api', {
        method: 'POST',
        headers: { 'X-Cache-Purge-Secret': 'super-secret' },
        body: JSON.stringify({ action: 'cache.purge' }),
      }),
      env,
    );
    const authRes = await proxy.handlePost(authorized.context);
    expect(authRes.status).toBe(200);
    expect(await authRes.json()).toEqual({ ok: true, data: { version: '555' } });
    expect(await kv.get(CACHE_VERSION_KEY)).toBe('555');
  });

  it('sets HttpOnly cookie and strips sessionToken on admin.login, forwards cookie as sessionToken, and clears on logout', async () => {
    const jwtSecret = 'edge-test-secret-32-bytes-minimum';
    const nowMs = Date.parse('2026-12-10T12:00:00Z');
    const validJwt = signTestJwt(
      {
        iss: 'news-admin',
        aud: 'news-admin',
        sub: 'editor@example.com',
        email: 'editor@example.com',
        name: 'Editor',
        role: 'admin',
        iat: Math.floor(nowMs / 1000),
        exp: Math.floor(nowMs / 1000) + 3600,
        jti: 'jti-1',
      },
      jwtSecret,
    );

    const forwardedBodies: Record<string, unknown>[] = [];
    const proxy = createApiProxy({
      cache: createMemoryCache(),
      now: () => nowMs,
      fetchImpl: async (_input, init) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        forwardedBodies.push(body);
        if (body.action === 'admin.login') {
          return new Response(
            JSON.stringify({
              ok: true,
              data: {
                editor: { email: 'editor@example.com', name: 'Editor', role: 'admin', active: true },
                expiresAt: '2026-12-10T13:00:00.000Z',
                sessionToken: validJwt,
              },
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            ok: true,
            data: { items: [], total: 0, page: 1, pageSize: 20 },
          }),
          { status: 200 },
        );
      },
    });

    const env: ApiEnv = {
      GAS_API_URL: 'https://script.google.com/macros/s/test/exec',
      SESSION_JWT_SECRET: jwtSecret,
    };

    // 1. Login sets cookie and strips sessionToken from JSON body
    const loginCtx = createContext(
      new Request('https://news.example.com/api', {
        method: 'POST',
        headers: { Origin: 'https://news.example.com' },
        body: JSON.stringify({ action: 'admin.login', idToken: 'google-id-tok' }),
      }),
      env,
    );
    const loginRes = await proxy.handlePost(loginCtx.context);
    expect(loginRes.status).toBe(200);
    const setCookie = loginRes.headers.get('Set-Cookie') ?? '';
    expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=${validJwt}`);
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).toContain('Secure');
    const loginJson = (await loginRes.json()) as { ok: boolean; data: Record<string, unknown> };
    expect(loginJson.ok).toBe(true);
    expect(loginJson.data.sessionToken).toBeUndefined();

    // 2. Subsequent admin.list with cookie injects sessionToken to GAS
    const listCtx = createContext(
      new Request('https://news.example.com/api', {
        method: 'POST',
        headers: {
          Origin: 'https://news.example.com',
          Cookie: `${SESSION_COOKIE_NAME}=${validJwt}`,
        },
        body: JSON.stringify({ action: 'admin.list', payload: { page: 1, pageSize: 20 } }),
      }),
      env,
    );
    const listRes = await proxy.handlePost(listCtx.context);
    expect(listRes.status).toBe(200);
    expect(forwardedBodies[1]?.sessionToken).toBe(validJwt);

    // 3. Logout clears cookie
    const logoutCtx = createContext(
      new Request('https://news.example.com/api', {
        method: 'POST',
        headers: { Origin: 'https://news.example.com' },
        body: JSON.stringify({ action: 'admin.logout' }),
      }),
      env,
    );
    const logoutRes = await proxy.handlePost(logoutCtx.context);
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get('Set-Cookie')).toContain(`${SESSION_COOKIE_NAME}=;`);
    expect(logoutRes.headers.get('Set-Cookie')).toContain('Max-Age=0');
    expect(await logoutRes.json()).toEqual({ ok: true, data: { loggedOut: true } });
  });

  it('rejects expired/tampered session cookies at the edge and blocks cross-origin POSTs', async () => {
    const jwtSecret = 'edge-test-secret-32-bytes-minimum';
    const nowMs = Date.parse('2026-12-10T12:00:00Z');
    let upstreamCalls = 0;

    const proxy = createApiProxy({
      cache: createMemoryCache(),
      now: () => nowMs,
      fetchImpl: async () => {
        upstreamCalls += 1;
        return new Response(JSON.stringify({ ok: true, data: {} }), { status: 200 });
      },
    });

    const env: ApiEnv = {
      GAS_API_URL: 'https://script.google.com/macros/s/test/exec',
      SESSION_JWT_SECRET: jwtSecret,
    };

    // Missing cookie
    const missingCtx = createContext(
      new Request('https://news.example.com/api', {
        method: 'POST',
        body: JSON.stringify({ action: 'admin.session' }),
      }),
      env,
    );
    const missingRes = await proxy.handlePost(missingCtx.context);
    expect(missingRes.status).toBe(401);
    expect(upstreamCalls).toBe(0);

    // Expired JWT cookie
    const expiredJwt = signTestJwt(
      {
        iss: 'news-admin',
        aud: 'news-admin',
        sub: 'editor@example.com',
        exp: Math.floor(nowMs / 1000) - 10,
      },
      jwtSecret,
    );
    const expiredCtx = createContext(
      new Request('https://news.example.com/api', {
        method: 'POST',
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${expiredJwt}` },
        body: JSON.stringify({ action: 'admin.session' }),
      }),
      env,
    );
    const expiredRes = await proxy.handlePost(expiredCtx.context);
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.headers.get('Set-Cookie')).toContain('Max-Age=0');
    expect(upstreamCalls).toBe(0);

    // Cross-origin POST blocked
    const csrfCtx = createContext(
      new Request('https://news.example.com/api', {
        method: 'POST',
        headers: { Origin: 'https://evil.example.com' },
        body: JSON.stringify({ action: 'admin.logout' }),
      }),
      env,
    );
    const csrfRes = await proxy.handlePost(csrfCtx.context);
    expect(csrfRes.status).toBe(403);
  });
});
