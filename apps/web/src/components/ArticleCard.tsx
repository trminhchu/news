import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { ArticleSummary } from '@news/shared';
import { formatPublishedDate } from '../lib/format';

export interface ArticleCardProps {
  article: ArticleSummary;
  categoryName?: string;
}

export function ArticleCard({ article, categoryName }: ArticleCardProps) {
  const [failedCoverUrl, setFailedCoverUrl] = useState<string | null>(null);
  const showCoverImage = Boolean(article.coverUrl) && failedCoverUrl !== article.coverUrl;
  const displayCategory = categoryName ?? article.categorySlug;

  return (
    <article className="group flex flex-col overflow-hidden rounded-lg border border-stone-200 bg-white transition-shadow hover:shadow-md">
      <Link
        to={`/article/${article.slug}`}
        aria-label={showCoverImage ? undefined : article.title}
        className="block aspect-[16/9] w-full overflow-hidden bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900"
      >
        {showCoverImage ? (
          <img
            src={article.coverUrl}
            alt={article.coverAlt}
            loading="lazy"
            decoding="async"
            onError={() => setFailedCoverUrl(article.coverUrl)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <div
            aria-hidden="true"
            className="flex h-full w-full flex-col items-center justify-center gap-2 border-b border-stone-200/80 bg-gradient-to-br from-stone-100 via-stone-50 to-stone-200/70 px-6 text-center transition-colors duration-300 group-hover:from-stone-100 group-hover:to-stone-200"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-7 w-7 text-stone-400 transition-transform duration-300 group-hover:scale-105"
            >
              <path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2" />
              <path d="M18 14h-8" />
              <path d="M15 18h-5" />
              <path d="M10 6h8v4h-8V6Z" />
            </svg>
            <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-400">
              {displayCategory}
            </span>
          </div>
        )}
      </Link>

      <div className="flex flex-1 flex-col p-4">
        <div className="mb-2 flex items-center justify-between gap-2 text-xs">
          <Link
            to={`/category/${article.categorySlug}`}
            className="font-semibold uppercase tracking-wider text-stone-700 hover:text-stone-900 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900"
          >
            {displayCategory}
          </Link>
          <time dateTime={article.publishedAt} className="text-stone-500">
            {formatPublishedDate(article.publishedAt)}
          </time>
        </div>

        <h3 className="font-serif text-lg font-bold leading-snug text-stone-900">
          <Link
            to={`/article/${article.slug}`}
            className="hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900"
          >
            {article.title}
          </Link>
        </h3>

        <p className="mt-2 line-clamp-3 flex-1 text-sm leading-relaxed text-stone-600">
          {article.summary}
        </p>

        <p className="mt-4 text-xs font-medium text-stone-700">By {article.authorName}</p>
      </div>
    </article>
  );
}
