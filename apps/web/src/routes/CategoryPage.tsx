import { useMemo } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import type { NewsApiClient } from '@news/shared';
import { ArticleCard } from '../components/ArticleCard';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { Pagination } from '../components/Pagination';
import { ArticleListSkeleton } from '../components/Skeleton';
import { defaultApiClient } from '../lib/api';
import { useDocumentMeta } from '../lib/meta';
import { useArticleListQuery, useCategoriesQuery } from '../lib/queries';

export interface CategoryPageProps {
  client?: NewsApiClient;
}

export function CategoryPage({ client = defaultApiClient }: CategoryPageProps) {
  const { slug = '' } = useParams<{ slug: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const pageParam = Number(searchParams.get('page') ?? '1');
  const page = Number.isInteger(pageParam) && pageParam > 0 ? pageParam : 1;

  const categoriesQuery = useCategoriesQuery(client);
  const listQuery = useArticleListQuery({ category: slug, page, pageSize: 12 }, client);

  const categoryName = useMemo(() => {
    const found = categoriesQuery.data?.categories.find((cat) => cat.slug === slug);
    return found?.name ?? slug;
  }, [categoriesQuery.data?.categories, slug]);

  useDocumentMeta({
    title: `${categoryName} — The Daily Dispatch`,
    description: `Latest ${categoryName} stories and reporting from The Daily Dispatch.`,
    canonicalPath: `/category/${slug}`,
  });

  function handlePageChange(nextPage: number) {
    setSearchParams({ page: String(nextPage) });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div className="space-y-8">
      <header className="border-b border-stone-200 pb-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">Category</p>
        <h1 className="mt-1 font-serif text-3xl font-bold text-stone-900">{categoryName}</h1>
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
          title="No articles in this category"
          description={`There are currently no published stories under "${categoryName}".`}
        />
      )}

      {listQuery.isSuccess && listQuery.data.items.length > 0 && (
        <>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {listQuery.data.items.map((article) => (
              <ArticleCard key={article.id} article={article} categoryName={categoryName} />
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
