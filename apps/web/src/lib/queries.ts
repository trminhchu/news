import { QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ListQuery, NewsApiClient } from '@news/shared';
import {
  ApiClientError,
  MAX_QUERY_RETRIES,
  QUERY_STALE_TIME_MS,
  defaultApiClient,
  unwrapApiResponse,
} from './api';

export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= MAX_QUERY_RETRIES) {
    return false;
  }
  if (error instanceof ApiClientError) {
    return error.isRetryable;
  }
  return true;
}

export function createAppQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: QUERY_STALE_TIME_MS,
        retry: shouldRetryQuery,
        refetchOnWindowFocus: false,
      },
    },
  });
}

export const queryKeys = {
  home: ['home'] as const,
  categories: ['categories'] as const,
  list: (query: Partial<ListQuery>) => ['list', query] as const,
  article: (slug: string) => ['article', slug] as const,
};

export function useHomeQuery(client: NewsApiClient = defaultApiClient) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: queryKeys.home,
    queryFn: async () => {
      const data = unwrapApiResponse(await client.getHome());
      queryClient.setQueryData(queryKeys.categories, { categories: data.categories });
      return data;
    },
  });
}

export function useCategoriesQuery(client: NewsApiClient = defaultApiClient) {
  return useQuery({
    queryKey: queryKeys.categories,
    queryFn: async () => unwrapApiResponse(await client.getCategories()),
  });
}

export function useArticleListQuery(
  query: Partial<ListQuery>,
  client: NewsApiClient = defaultApiClient,
) {
  return useQuery({
    queryKey: queryKeys.list(query),
    queryFn: async () => unwrapApiResponse(await client.getList(query)),
  });
}

export function useArticleQuery(slug: string, client: NewsApiClient = defaultApiClient) {
  return useQuery({
    queryKey: queryKeys.article(slug),
    queryFn: async () => unwrapApiResponse(await client.getArticle({ slug })),
    enabled: slug.length > 0,
  });
}
