import { Link } from 'react-router-dom';
import type { ArticleSummary } from '@news/shared';
import { formatPublishedDate } from '../lib/format';

export interface ArticleCardProps {
  article: ArticleSummary;
  categoryName?: string;
}

export function ArticleCard({ article, categoryName }: ArticleCardProps) {
  return (
    <article className="group flex flex-col overflow-hidden rounded-lg border border-stone-200 bg-white transition-shadow hover:shadow-md">
      {article.coverUrl && (
        <Link
          to={`/article/${article.slug}`}
          className="block aspect-[16/9] w-full overflow-hidden bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900"
        >
          <img
            src={article.coverUrl}
            alt={article.coverAlt}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        </Link>
      )}

      <div className="flex flex-1 flex-col p-4">
        <div className="mb-2 flex items-center justify-between gap-2 text-xs">
          <Link
            to={`/category/${article.categorySlug}`}
            className="font-semibold uppercase tracking-wider text-stone-700 hover:text-stone-900 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900"
          >
            {categoryName ?? article.categorySlug}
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
