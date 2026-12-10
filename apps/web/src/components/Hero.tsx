import { Link } from 'react-router-dom';
import type { ArticleSummary } from '@news/shared';
import { formatPublishedDate } from '../lib/format';

export interface HeroProps {
  article: ArticleSummary;
  categoryName?: string;
}

export function Hero({ article, categoryName }: HeroProps) {
  const hasCover = Boolean(article.coverUrl);

  return (
    <section aria-label="Featured post" className="overflow-hidden rounded-xl border border-stone-200 bg-white">
      <div className="grid gap-6 md:grid-cols-12 md:items-center">
        {hasCover && (
          <Link
            to={`/article/${article.slug}`}
            className="block aspect-[16/9] w-full overflow-hidden bg-stone-100 md:col-span-7 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900"
          >
            <img
              src={article.coverUrl}
              alt={article.coverAlt}
              loading="eager"
              fetchPriority="high"
              className="h-full w-full object-cover"
            />
          </Link>
        )}

        <div
          className={`flex flex-col justify-center p-5 sm:p-6 ${
            hasCover ? 'md:col-span-5 md:py-8 md:pr-8' : 'md:col-span-12 md:p-8'
          }`}
        >
          <div className="mb-3 flex items-center gap-3 text-xs">
            <span className="rounded bg-stone-900 px-2 py-0.5 font-semibold uppercase tracking-wider text-white">
              Featured
            </span>
            <Link
              to={`/category/${article.categorySlug}`}
              className="font-semibold uppercase tracking-wider text-stone-700 hover:text-stone-900 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900"
            >
              {categoryName ?? article.categorySlug}
            </Link>
          </div>

          <h2 className="font-serif text-2xl font-bold leading-tight text-stone-900 sm:text-3xl">
            <Link
              to={`/article/${article.slug}`}
              className="hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900"
            >
              {article.title}
            </Link>
          </h2>

          <p className="mt-3 text-sm leading-relaxed text-stone-600 sm:text-base">
            {article.summary}
          </p>

          <div className="mt-5 flex items-center gap-2 text-xs text-stone-500">
            <span className="font-medium text-stone-700">By {article.authorName}</span>
            <span aria-hidden="true">·</span>
            <time dateTime={article.publishedAt}>{formatPublishedDate(article.publishedAt)}</time>
          </div>
        </div>
      </div>
    </section>
  );
}
