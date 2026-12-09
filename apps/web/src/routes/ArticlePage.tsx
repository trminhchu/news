import { useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import { Link, useParams } from 'react-router-dom';
import type { NewsApiClient } from '@news/shared';
import { ArticleCard } from '../components/ArticleCard';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { ArticleDetailSkeleton } from '../components/Skeleton';
import { ApiClientError, defaultApiClient } from '../lib/api';
import { formatPublishedDate } from '../lib/format';
import { useDocumentMeta } from '../lib/meta';
import { useArticleQuery, useCategoriesQuery } from '../lib/queries';

export interface ArticlePageProps {
  client?: NewsApiClient;
}

export function ArticlePage({ client = defaultApiClient }: ArticlePageProps) {
  const { slug = '' } = useParams<{ slug: string }>();
  const articleQuery = useArticleQuery(slug, client);
  const categoriesQuery = useCategoriesQuery(client);

  useDocumentMeta({
    title: articleQuery.data
      ? `${articleQuery.data.article.title} — The Daily Dispatch`
      : 'Article — The Daily Dispatch',
    description: articleQuery.data?.article.summary,
    canonicalPath: `/article/${slug}`,
    ogType: 'article',
    ogImage: articleQuery.data?.article.coverUrl,
  });

  const categoryMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const cat of categoriesQuery.data?.categories ?? []) {
      map.set(cat.slug, cat.name);
    }
    return map;
  }, [categoriesQuery.data?.categories]);

  if (articleQuery.isPending) {
    return <ArticleDetailSkeleton />;
  }

  if (articleQuery.isError) {
    if (articleQuery.error instanceof ApiClientError && articleQuery.error.code === 'NOT_FOUND') {
      return (
        <EmptyState
          title="Article not found"
          description="This story may have been moved, unpublished, or does not exist."
        />
      );
    }
    return (
      <ErrorState
        message={articleQuery.error instanceof Error ? articleQuery.error.message : undefined}
        onRetry={() => {
          void articleQuery.refetch();
        }}
      />
    );
  }

  const { article, related } = articleQuery.data;
  const categoryName = categoryMap.get(article.categorySlug) ?? article.categorySlug;

  return (
    <div className="space-y-14">
      <article className="mx-auto max-w-3xl">
        <header className="space-y-4">
          <div className="flex items-center gap-3 text-xs">
            <Link
              to={`/category/${article.categorySlug}`}
              className="font-semibold uppercase tracking-wider text-stone-700 hover:text-stone-900 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900"
            >
              {categoryName}
            </Link>
            <span aria-hidden="true" className="text-stone-400">
              ·
            </span>
            <time dateTime={article.publishedAt} className="text-stone-500">
              {formatPublishedDate(article.publishedAt)}
            </time>
          </div>

          <h1 className="font-serif text-3xl font-bold leading-tight text-stone-900 sm:text-4xl">
            {article.title}
          </h1>

          <p className="text-lg leading-relaxed text-stone-600">{article.summary}</p>

          <p className="text-sm font-medium text-stone-800">By {article.authorName}</p>
        </header>

        <figure className="my-8">
          <div className="aspect-[16/9] w-full overflow-hidden rounded-xl bg-stone-100">
            <img
              src={article.coverUrl}
              alt={article.coverAlt}
              loading="eager"
              fetchPriority="high"
              className="h-full w-full object-cover"
            />
          </div>
          <figcaption className="mt-2 text-xs text-stone-500">{article.coverAlt}</figcaption>
        </figure>

        <div className="space-y-4 text-base leading-relaxed text-stone-800 [&_blockquote]:border-l-4 [&_blockquote]:border-stone-300 [&_blockquote]:pl-4 [&_blockquote]:italic [&_h2]:mt-8 [&_h2]:font-serif [&_h2]:text-2xl [&_h2]:font-bold [&_h2]:text-stone-900 [&_h3]:mt-6 [&_h3]:font-serif [&_h3]:text-xl [&_h3]:font-bold [&_h3]:text-stone-900 [&_li]:ml-6 [&_li]:list-disc [&_p]:leading-7 [&_strong]:font-semibold">
          <ReactMarkdown skipHtml>{article.body}</ReactMarkdown>
        </div>

        {article.tags.length > 0 && (
          <footer className="mt-10 border-t border-stone-200 pt-6">
            <ul aria-label="Article tags" className="flex flex-wrap gap-2">
              {article.tags.map((tag) => (
                <li key={tag}>
                  <Link
                    to={`/search?q=${encodeURIComponent(tag)}`}
                    className="inline-block rounded-full border border-stone-200 bg-white px-3 py-1 text-xs font-medium text-stone-700 hover:border-stone-400 hover:text-stone-900"
                  >
                    #{tag}
                  </Link>
                </li>
              ))}
            </ul>
          </footer>
        )}
      </article>

      {related.length > 0 && (
        <section aria-labelledby="related-heading" className="border-t border-stone-200 pt-10">
          <h2 id="related-heading" className="mb-6 font-serif text-2xl font-bold text-stone-900">
            Related Stories
          </h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((item) => (
              <ArticleCard
                key={item.id}
                article={item}
                categoryName={categoryMap.get(item.categorySlug)}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
