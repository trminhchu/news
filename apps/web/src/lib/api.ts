import {
  createNewsApiClient,
  type ApiErrorCode,
  type ApiResponse,
  type NewsApiClient,
} from '@news/shared';

export const REQUEST_TIMEOUT_MS = 20_000;
export const QUERY_STALE_TIME_MS = 5 * 60 * 1000;
export const MAX_QUERY_RETRIES = 2;

export class ApiClientError extends Error {
  readonly code: ApiErrorCode;

  constructor(code: ApiErrorCode, message: string) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
  }

  get isRetryable(): boolean {
    return this.code === 'BUSY' || this.code === 'INTERNAL';
  }
}

export function unwrapApiResponse<T>(response: ApiResponse<T>): T {
  if (!response.ok) {
    throw new ApiClientError(response.error.code, response.error.message);
  }
  return response.data;
}

export function createWebApiClient(): NewsApiClient {
  const apiUrl = import.meta.env.VITE_API_URL as string | undefined;
  return createNewsApiClient({
    apiUrl,
    timeoutMs: REQUEST_TIMEOUT_MS,
  });
}

export const defaultApiClient: NewsApiClient = createWebApiClient();
