import { useState, type FormEvent } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import type { Category } from '@news/shared';

export interface HeaderProps {
  categories: Category[];
  initialQuery?: string;
}

export function Header({ categories, initialQuery = '' }: HeaderProps) {
  const [query, setQuery] = useState(initialQuery);
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = query.trim();
    setMenuOpen(false);
    if (trimmed) {
      navigate(`/search?q=${encodeURIComponent(trimmed)}`);
    } else {
      navigate('/search');
    }
  }

  return (
    <header className="border-b border-stone-200 bg-white">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-stone-900 focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        Skip to main content
      </a>

      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex h-16 items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-controls="primary-navigation"
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="inline-flex items-center justify-center rounded-md border border-stone-300 p-2 text-stone-700 hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 md:hidden"
            >
              <span aria-hidden="true" className="text-sm font-semibold">
                {menuOpen ? '✕' : '☰'}
              </span>
            </button>

            <Link
              to="/"
              className="font-serif text-2xl font-bold tracking-tight text-stone-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900"
            >
              The Daily Dispatch
            </Link>
          </div>

          <form
            role="search"
            onSubmit={handleSearchSubmit}
            className="hidden items-center gap-2 sm:flex"
          >
            <label htmlFor="header-search" className="sr-only">
              Search articles
            </label>
            <input
              id="header-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search articles..."
              className="w-48 rounded-md border border-stone-300 bg-stone-50 px-3 py-1.5 text-sm text-stone-900 placeholder:text-stone-500 focus:border-stone-900 focus:bg-white focus:outline-none md:w-64"
            />
            <button
              type="submit"
              className="rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900"
            >
              Search
            </button>
          </form>
        </div>

        <nav
          id="primary-navigation"
          aria-label="Primary categories"
          className={`${menuOpen ? 'block' : 'hidden'} border-t border-stone-200 py-3 md:block`}
        >
          <ul className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center md:gap-6">
            <li>
              <NavLink
                to="/"
                end
                onClick={() => setMenuOpen(false)}
                className={({ isActive }) =>
                  `block py-1 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 ${
                    isActive ? 'text-stone-900 underline underline-offset-4' : 'text-stone-600 hover:text-stone-900'
                  }`
                }
              >
                Home
              </NavLink>
            </li>
            {categories.map((category) => (
              <li key={category.slug}>
                <NavLink
                  to={`/category/${category.slug}`}
                  onClick={() => setMenuOpen(false)}
                  className={({ isActive }) =>
                    `block py-1 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 ${
                      isActive
                        ? 'text-stone-900 underline underline-offset-4'
                        : 'text-stone-600 hover:text-stone-900'
                    }`
                  }
                >
                  {category.name}
                </NavLink>
              </li>
            ))}
          </ul>

          <form
            role="search"
            onSubmit={handleSearchSubmit}
            className="mt-3 flex items-center gap-2 sm:hidden"
          >
            <label htmlFor="mobile-search" className="sr-only">
              Search articles
            </label>
            <input
              id="mobile-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search articles..."
              className="min-w-0 flex-1 rounded-md border border-stone-300 bg-stone-50 px-3 py-1.5 text-sm text-stone-900 placeholder:text-stone-500 focus:border-stone-900 focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-800"
            >
              Search
            </button>
          </form>
        </nav>
      </div>
    </header>
  );
}
