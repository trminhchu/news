export const CHUNK_SIZE = 30_000;
export const CACHE_TTL_SECONDS = 600;
export const DATA_VERSION_KEY = 'DATA_VERSION';

export interface CacheStore {
  get(key: string): string | null;
  getAll(keys: string[]): Record<string, string>;
  putAll(values: Record<string, string>, expirationInSeconds?: number): void;
}

export interface PropertyStore {
  getProperty(key: string): string | null;
  setProperty(key: string, value: string): void;
}

export interface CacheDependencies {
  cache?: CacheStore;
  properties?: PropertyStore;
}

function getCacheStore(deps?: CacheDependencies): CacheStore {
  return deps?.cache ?? CacheService.getScriptCache();
}

function getPropertyStore(deps?: CacheDependencies): PropertyStore {
  return deps?.properties ?? PropertiesService.getScriptProperties();
}

export function getDataVersion(deps?: CacheDependencies): string {
  const props = getPropertyStore(deps);
  const current = props.getProperty(DATA_VERSION_KEY);
  return current && current.trim().length > 0 ? current.trim() : '1';
}

export function bumpDataVersion(deps?: CacheDependencies): string {
  const props = getPropertyStore(deps);
  const currentNum = Number.parseInt(getDataVersion(deps), 10);
  const next = Number.isFinite(currentNum) && currentNum > 0 ? String(currentNum + 1) : '2';
  props.setProperty(DATA_VERSION_KEY, next);
  return next;
}

export function buildVersionedKey(baseKey: string, deps?: CacheDependencies): string {
  return `r4:v${getDataVersion(deps)}:${baseKey}`;
}

export function getCachedJson<T>(baseKey: string, deps?: CacheDependencies): T | null {
  const cache = getCacheStore(deps);
  const fullKey = buildVersionedKey(baseKey, deps);
  const manifestRaw = cache.get(fullKey);
  if (!manifestRaw) {
    return null;
  }

  let chunkCount = 0;
  try {
    const manifest = JSON.parse(manifestRaw) as { chunks?: unknown };
    if (typeof manifest.chunks !== 'number' || !Number.isInteger(manifest.chunks) || manifest.chunks <= 0) {
      return null;
    }
    chunkCount = manifest.chunks;
  } catch {
    return null;
  }

  const chunkKeys: string[] = [];
  for (let i = 0; i < chunkCount; i += 1) {
    chunkKeys.push(`${fullKey}:${i}`);
  }

  const chunksMap = cache.getAll(chunkKeys);
  const parts: string[] = [];
  for (const chunkKey of chunkKeys) {
    const chunk = chunksMap[chunkKey];
    if (typeof chunk !== 'string') {
      return null;
    }
    parts.push(chunk);
  }

  try {
    return JSON.parse(parts.join('')) as T;
  } catch {
    return null;
  }
}

export function setCachedJson(
  baseKey: string,
  value: unknown,
  ttlSeconds = CACHE_TTL_SECONDS,
  deps?: CacheDependencies,
): void {
  const cache = getCacheStore(deps);
  const fullKey = buildVersionedKey(baseKey, deps);
  const serialized = JSON.stringify(value);
  const entries: Record<string, string> = {};

  const chunkCount = Math.max(1, Math.ceil(serialized.length / CHUNK_SIZE));
  entries[fullKey] = JSON.stringify({ chunks: chunkCount });

  for (let i = 0; i < chunkCount; i += 1) {
    const start = i * CHUNK_SIZE;
    entries[`${fullKey}:${i}`] = serialized.slice(start, start + CHUNK_SIZE);
  }

  cache.putAll(entries, ttlSeconds);
}
