import { Link } from 'react-router-dom';
import type { Category } from '@news/shared';

export interface FooterProps {
  categories: Category[];
}

export function Footer({ categories }: FooterProps) {
  return (
    <footer className="mt-16 border-t border-stone-200 bg-stone-50 py-10">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <Link to="/" className="font-serif text-lg font-bold text-stone-900">
            The Daily Dispatch
          </Link>
          <p className="mt-1 text-sm text-stone-600">
            Independent reporting across world news, technology, business, and culture.
          </p>
        </div>

        {categories.length > 0 && (
          <nav aria-label="Footer categories">
            <ul className="flex flex-wrap gap-4 text-sm text-stone-600">
              {categories.map((category) => (
                <li key={category.slug}>
                  <Link
                    to={`/category/${category.slug}`}
                    className="hover:text-stone-900 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900"
                  >
                    {category.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
    </footer>
  );
}
