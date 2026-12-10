import { lazy, Suspense, useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import type { NewsApiClient } from '@news/shared';
import { Layout } from './components/Layout';
import { defaultApiClient } from './lib/api';
import { createAppQueryClient } from './lib/queries';
import { HomePage } from './routes/HomePage';

const ArticlePage = lazy(() =>
  import('./routes/ArticlePage').then((mod) => ({ default: mod.ArticlePage })),
);
const CategoryPage = lazy(() =>
  import('./routes/CategoryPage').then((mod) => ({ default: mod.CategoryPage })),
);
const SearchPage = lazy(() =>
  import('./routes/SearchPage').then((mod) => ({ default: mod.SearchPage })),
);
const NotFoundPage = lazy(() =>
  import('./routes/NotFoundPage').then((mod) => ({ default: mod.NotFoundPage })),
);
const AdminApp = lazy(() => import('./features/admin/AdminApp'));

export interface AppRoutesProps {
  client?: NewsApiClient;
}

export function AppRoutes({ client = defaultApiClient }: AppRoutesProps) {
  return (
    <Layout client={client}>
      <Suspense
        fallback={
          <div role="status" className="p-6 text-sm text-stone-600">
            Loading...
          </div>
        }
      >
        <Routes>
          <Route path="/" element={<HomePage client={client} />} />
          <Route path="/category/:slug" element={<CategoryPage client={client} />} />
          <Route path="/article/:slug" element={<ArticlePage client={client} />} />
          <Route path="/search" element={<SearchPage client={client} />} />
          <Route
            path="/admin/*"
            element={
              <Suspense
                fallback={
                  <div role="status" className="p-6 text-sm text-stone-600">
                    Loading admin...
                  </div>
                }
              >
                <AdminApp client={client} />
              </Suspense>
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </Layout>
  );
}

export interface AppProps {
  client?: NewsApiClient;
}

export function App({ client = defaultApiClient }: AppProps) {
  const [queryClient] = useState(() => createAppQueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppRoutes client={client} />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
