import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { NewsApiClient } from '@news/shared';
import { defaultApiClient } from '../lib/api';
import { useCategoriesQuery } from '../lib/queries';
import { Footer } from './Footer';
import { Header } from './Header';

export interface LayoutProps {
  children: ReactNode;
  client?: NewsApiClient;
}

export function Layout({ children, client = defaultApiClient }: LayoutProps) {
  const [searchParams] = useSearchParams();
  const categoriesQuery = useCategoriesQuery(client);
  const categories = categoriesQuery.data?.categories ?? [];
  const initialQuery = searchParams.get('q') ?? '';

  return (
    <div className="flex min-h-screen flex-col bg-stone-50 text-stone-900">
      <Header categories={categories} initialQuery={initialQuery} />
      <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        {children}
      </main>
      <Footer categories={categories} />
    </div>
  );
}
