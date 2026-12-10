import { useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { NewsApiClient } from '@news/shared';
import { ArticleCard } from '../components/ArticleCard';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { Pagination } from '../components/Pagination';
import { ArticleListSkeleton } from '../components/Skeleton';
import { defaultApiClient } from '../lib/api';
import { useDocumentMeta } from '../lib/meta';
import { useArticleListQuery, useCategoriesQuery } from '../lib/queries';

export interface SearchPageProps {
  client?: NewsApiClient;
}

export function SearchPage({ client = defaultApiClient }: SearchPageProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryParam = (searchParams.get('q') ?? '').trim();

  useDocumentMeta({
    title: queryParam
      ? `Search: ${queryParam} — The Development of Things`
      : 'Search — The Development of Things',
    canonicalPath: '/search',
  });
  const pageParam = Number(searchParams.get('page') ?? '1');
  const page = Number.isInteger(pageParam) && pageParam > 0 ? pageParam : 1;

  const [inputValue, setInputValue] = useState(queryParam);
  const categoriesQuery = useCategoriesQuery(client);
  const listQuery = useArticleListQuery(
    { q: queryParam || undefined, page, pageSize: 12 },
    client,
  );

  const categoryMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const cat of categoriesQuery.data?.categories ?? []) {
      map.set(cat.slug, cat.name);
    }
    return map;
  }, [categoriesQuery.data?.categories]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = inputValue.trim();
    if (trimmed) {
      setSearchParams({ q: trimmed, page: '1' });
    } else {
      setSearchParams({});
    }
  }

  function handlePageChange(nextPage: number) {
    const nextParams: Record<string, string> = { page: String(nextPage) };
    if (queryParam) {
      nextParams.q = queryParam;
    }
    setSearchParams(nextParams);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div className="space-y-8">
      <header className="space-y-4 border-b border-stone-200 pb-6">
        <h1 className="font-serif text-3xl font-bold text-stone-900">
          {queryParam ? `Search results for "${queryParam}"` : 'Search Articles'}
        </h1>

        <form role="search" onSubmit={handleSubmit} className="flex max-w-xl gap-2">
          <label htmlFor="page-search-input" className="sr-only">
            Search articles
          </label>
          <input
            id="page-search-input"
            type="search"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder="Search headlines, summaries, or tags..."
            className="min-w-0 flex-1 rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-500 focus:border-stone-900 focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900"
          >
            Search
          </button>
        </form>
      </header>

      {listQuery.isPending && <ArticleListSkeleton />}

      {listQuery.isError && (
        <ErrorState
          message={listQuery.error instanceof Error ? listQuery.error.message : undefined}
          onRetry={() => {
            void listQuery.refetch();
          }}
        />
      )}

      {listQuery.isSuccess && listQuery.data.items.length === 0 && (
        <EmptyState
          title="No matching articles"
          description={
            queryParam
              ? `No stories matched "${queryParam}". Try another keyword.`
              : 'No published articles found.'
          }
        />
      )}

      {listQuery.isSuccess && listQuery.data.items.length > 0 && (
        <>
          <p className="text-sm text-stone-600">
            Showing {listQuery.data.items.length} of {listQuery.data.total} articles
          </p>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {listQuery.data.items.map((article) => (
              <ArticleCard
                key={article.id}
                article={article}
                categoryName={categoryMap.get(article.categorySlug)}
              />
            ))}
          </div>
          <Pagination
            page={listQuery.data.page}
            pageSize={listQuery.data.pageSize}
            total={listQuery.data.total}
            onPageChange={handlePageChange}
          />
        </>
      )}
    </div>
  );
}
