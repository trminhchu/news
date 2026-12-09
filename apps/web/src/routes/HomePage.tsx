import { useMemo } from 'react';
import type { NewsApiClient } from '@news/shared';
import { ArticleCard } from '../components/ArticleCard';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { Hero } from '../components/Hero';
import { HomeSkeleton } from '../components/Skeleton';
import { defaultApiClient } from '../lib/api';
import { useDocumentMeta } from '../lib/meta';
import { useHomeQuery } from '../lib/queries';

export interface HomePageProps {
  client?: NewsApiClient;
}

export function HomePage({ client = defaultApiClient }: HomePageProps) {
  useDocumentMeta({
    title: 'The Daily Dispatch — Independent News & Analysis',
    canonicalPath: '/',
  });
  const homeQuery = useHomeQuery(client);

  const categoryMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const cat of homeQuery.data?.categories ?? []) {
      map.set(cat.slug, cat.name);
    }
    return map;
  }, [homeQuery.data?.categories]);

  if (homeQuery.isPending) {
    return <HomeSkeleton />;
  }

  if (homeQuery.isError) {
    return (
      <ErrorState
        message={homeQuery.error instanceof Error ? homeQuery.error.message : undefined}
        onRetry={() => {
          void homeQuery.refetch();
        }}
      />
    );
  }

  const { featured, latest } = homeQuery.data;
  const heroArticle = featured[0] ?? latest[0];
  const heroId = heroArticle?.id;
  const remainingFeatured = featured.filter((item) => item.id !== heroId);
  const latestWithoutHero = latest.filter((item) => item.id !== heroId);

  if (!heroArticle && latestWithoutHero.length === 0) {
    return (
      <EmptyState
        title="No stories published yet"
        description="Check back soon for the latest reporting and analysis."
      />
    );
  }

  return (
    <div className="space-y-12">
      <h1 className="sr-only">The Daily Dispatch — Top Stories</h1>

      {heroArticle && (
        <Hero article={heroArticle} categoryName={categoryMap.get(heroArticle.categorySlug)} />
      )}

      {remainingFeatured.length > 0 && (
        <section aria-labelledby="featured-heading">
          <h2 id="featured-heading" className="mb-5 font-serif text-2xl font-bold text-stone-900">
            More Featured
          </h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {remainingFeatured.map((article) => (
              <ArticleCard
                key={article.id}
                article={article}
                categoryName={categoryMap.get(article.categorySlug)}
              />
            ))}
          </div>
        </section>
      )}

      {latestWithoutHero.length > 0 && (
        <section aria-labelledby="latest-heading">
          <h2 id="latest-heading" className="mb-5 font-serif text-2xl font-bold text-stone-900">
            Latest News
          </h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {latestWithoutHero.map((article) => (
              <ArticleCard
                key={article.id}
                article={article}
                categoryName={categoryMap.get(article.categorySlug)}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
