import { describe, expect, it } from 'vitest';
import {
  CACHE_VERSION_KEY,
  createApiProxy,
  type ApiEnv,
  type CacheLike,
  type KVNamespaceLike,
  type PagesContext,
} from './api';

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

    const env: ApiEnv = { GAS_API_URL: 'https://script.google.com/macros/s/test/exec', NEWS_CACHE_KV: kv };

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

  it('serves stale cached responses immediately and revalidates in the background', async () => {
    let currentTime = 1_000_000;
    let upstreamCalls = 0;
    const cache = createMemoryCache();
    const proxy = createApiProxy({
      cache,
      now: () => currentTime,
      fetchImpl: async () => {
        upstreamCalls += 1;
        return new Response(JSON.stringify({ ok: true, data: { call: upstreamCalls } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    });

    const env: ApiEnv = { GAS_API_URL: 'https://script.google.com/macros/s/test/exec' };

    const first = createContext(new Request('https://news.example.com/api?action=home'), env);
    const res1 = await proxy.handleGet(first.context);
    await first.flushWaitUntil();
    expect(res1.headers.get('X-Cache')).toBe('MISS');
    expect(await res1.json()).toEqual({ ok: true, data: { call: 1 } });

    currentTime += 61_000;
    const second = createContext(new Request('https://news.example.com/api?action=home'), env);
    const res2 = await proxy.handleGet(second.context);
    expect(res2.headers.get('X-Cache')).toBe('STALE');
    expect(await res2.json()).toEqual({ ok: true, data: { call: 1 } });

    await second.flushWaitUntil();
    expect(upstreamCalls).toBe(2);

    const third = createContext(new Request('https://news.example.com/api?action=home'), env);
    const res3 = await proxy.handleGet(third.context);
    expect(res3.headers.get('X-Cache')).toBe('HIT');
    expect(await res3.json()).toEqual({ ok: true, data: { call: 2 } });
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

    const env: ApiEnv = { GAS_API_URL: 'https://script.google.com/macros/s/test/exec', NEWS_CACHE_KV: kv };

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

    const env: ApiEnv = { GAS_API_URL: 'https://script.google.com/macros/s/test/exec', NEWS_CACHE_KV: kv };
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
      NEWS_CACHE_KV: kv,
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
});
