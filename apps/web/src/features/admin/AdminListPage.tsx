import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import type { Article, ArticleStatus, NewsApiClient } from '@news/shared';
import { ErrorState } from '../../components/ErrorState';
import { Pagination } from '../../components/Pagination';
import { ApiClientError, defaultApiClient, unwrapApiResponse } from '../../lib/api';
import { formatPublishedDate } from '../../lib/format';
import { useAdminAuth } from './AdminAuthContext';

function getDisplayStatus(article: Article): { label: string; className: string } {
  if (article.status === 'draft') {
    return { label: 'Draft', className: 'bg-stone-200 text-stone-800' };
  }
  const publishedMs = Date.parse(article.publishedAt);
  if (!Number.isNaN(publishedMs) && publishedMs > Date.now()) {
    return { label: 'Scheduled', className: 'bg-amber-100 text-amber-900' };
  }
  return { label: 'Published', className: 'bg-emerald-100 text-emerald-900' };
}

export interface AdminListPageProps {
  client?: NewsApiClient;
}

export function AdminListPage({ client = defaultApiClient }: AdminListPageProps) {
  const { idToken, expireSession } = useAdminAuth();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<ArticleStatus | ''>('');
  const [searchInput, setSearchInput] = useState('');
  const [submittedQ, setSubmittedQ] = useState('');
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ['admin', 'list', { status: statusFilter, q: submittedQ, page }],
    enabled: Boolean(idToken),
    queryFn: async () => {
      const response = await client.adminList(idToken ?? '', {
        status: statusFilter || undefined,
        q: submittedQ || undefined,
        page,
        pageSize: 20,
      });
      if (!response.ok && response.error.code === 'UNAUTHORIZED') {
        expireSession();
      }
      return unwrapApiResponse(response);
    },
  });

  const togglePublishMutation = useMutation({
    mutationFn: async (article: Article) => {
      if (!idToken) {
        throw new ApiClientError('UNAUTHORIZED', 'Sign in required');
      }
      const res =
        article.status === 'published'
          ? await client.adminUnpublish(idToken, { id: article.id, version: article.version })
          : await client.adminPublish(idToken, { id: article.id, version: article.version });
      if (!res.ok && res.error.code === 'UNAUTHORIZED') {
        expireSession();
      }
      return unwrapApiResponse(res);
    },
    onSuccess: () => {
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
      void queryClient.invalidateQueries({ queryKey: ['home'] });
      void queryClient.invalidateQueries({ queryKey: ['list'] });
    },
    onError: (error) => {
      setActionError(error instanceof Error ? error.message : 'Action failed');
    },
  });

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setSubmittedQ(searchInput.trim());
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-serif text-2xl font-bold text-stone-900">Manage Articles</h1>
        <Link
          to="/admin/new"
          className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800"
        >
          + New Article
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-stone-200 bg-white p-4">
        <label htmlFor="admin-status-filter" className="sr-only">
          Filter by status
        </label>
        <select
          id="admin-status-filter"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as ArticleStatus | '');
            setPage(1);
          }}
          className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-900"
        >
          <option value="">All statuses</option>
          <option value="published">Published</option>
          <option value="draft">Draft</option>
        </select>

        <form onSubmit={handleSearch} className="flex flex-1 gap-2">
          <label htmlFor="admin-search-input" className="sr-only">
            Search admin articles
          </label>
          <input
            id="admin-search-input"
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Filter by title, summary, or slug..."
            className="min-w-0 flex-1 rounded-md border border-stone-300 px-3 py-1.5 text-sm text-stone-900"
          />
          <button
            type="submit"
            className="rounded-md border border-stone-300 bg-stone-50 px-3 py-1.5 text-sm font-medium text-stone-800 hover:bg-stone-100"
          >
            Filter
          </button>
        </form>
      </div>

      {actionError && (
        <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {actionError}
        </div>
      )}

      {listQuery.isPending && (
        <div role="status" className="rounded-lg border border-stone-200 bg-white p-6 text-sm text-stone-600">
          Loading articles...
        </div>
      )}

      {listQuery.isError && (
        <ErrorState
          message={listQuery.error instanceof Error ? listQuery.error.message : undefined}
          onRetry={() => {
            void listQuery.refetch();
          }}
        />
      )}

      {listQuery.isSuccess && (
        <>
          <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
            <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
              <thead className="bg-stone-50 text-xs font-semibold uppercase tracking-wider text-stone-600">
                <tr>
                  <th className="px-4 py-3">Title</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Published</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {listQuery.data.items.map((article) => {
                  const badge = getDisplayStatus(article);
                  return (
                    <tr key={article.id} className="hover:bg-stone-50">
                      <td className="px-4 py-3">
                        <Link
                          to={`/admin/edit/${article.id}`}
                          className="font-medium text-stone-900 hover:underline"
                        >
                          {article.title}
                        </Link>
                        <div className="text-xs text-stone-500">/{article.slug}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-stone-700">{article.categorySlug}</td>
                      <td className="px-4 py-3 text-stone-600">
                        {formatPublishedDate(article.publishedAt)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Link
                            to={`/admin/edit/${article.id}`}
                            className="rounded border border-stone-300 px-2.5 py-1 text-xs font-medium text-stone-800 hover:bg-stone-100"
                          >
                            Edit
                          </Link>
                          <button
                            type="button"
                            disabled={togglePublishMutation.isPending}
                            onClick={() => togglePublishMutation.mutate(article)}
                            className="rounded border border-stone-300 px-2.5 py-1 text-xs font-medium text-stone-800 hover:bg-stone-100 disabled:opacity-50"
                          >
                            {article.status === 'published' ? 'Unpublish' : 'Publish'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {listQuery.data.items.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-stone-500">
                      No articles match the current filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <Pagination
            page={listQuery.data.page}
            pageSize={listQuery.data.pageSize}
            total={listQuery.data.total}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}
