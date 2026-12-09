import { lazy, Suspense, useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import type { NewsApiClient } from '@news/shared';
import { Layout } from './components/Layout';
import { defaultApiClient } from './lib/api';
import { createAppQueryClient } from './lib/queries';
import { ArticlePage } from './routes/ArticlePage';
import { CategoryPage } from './routes/CategoryPage';
import { HomePage } from './routes/HomePage';
import { NotFoundPage } from './routes/NotFoundPage';
import { SearchPage } from './routes/SearchPage';

const AdminApp = lazy(() => import('./features/admin/AdminApp'));

export interface AppRoutesProps {
  client?: NewsApiClient;
}

export function AppRoutes({ client = defaultApiClient }: AppRoutesProps) {
  return (
    <Layout client={client}>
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
