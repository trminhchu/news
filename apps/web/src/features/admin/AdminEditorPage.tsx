import { useEffect, useState, type FormEvent } from 'react';
import ReactMarkdown from 'react-markdown';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { parseEmbedUrl, slugify, type Article, type NewsApiClient } from '@news/shared';
import { EmbedPlayer } from '../../components/EmbedPlayer';
import { ErrorState } from '../../components/ErrorState';
import { ApiClientError, defaultApiClient, unwrapApiResponse } from '../../lib/api';
import { useCategoriesQuery } from '../../lib/queries';
import { useAdminAuth } from './AdminAuthContext';

interface ArticleFormState {
  title: string;
  slug: string;
  summary: string;
  body: string;
  categorySlug: string;
  tagsText: string;
  coverUrl: string;
  coverAlt: string;
  sourceName: string;
  sourceUrl: string;
  embedUrl: string;
  authorName: string;
  featured: boolean;
  scheduleAtLocal: string;
}

function toLocalDateTimeInput(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function fromArticle(article: Article): ArticleFormState {
  return {
    title: article.title,
    slug: article.slug,
    summary: article.summary,
    body: article.body,
    categorySlug: article.categorySlug,
    tagsText: article.tags.join(', '),
    coverUrl: article.coverUrl,
    coverAlt: article.coverAlt,
    sourceName: article.sourceName,
    sourceUrl: article.sourceUrl,
    embedUrl: article.embedUrl,
    authorName: article.authorName,
    featured: article.featured,
    scheduleAtLocal: toLocalDateTimeInput(article.publishedAt),
  };
}

function emptyForm(defaultCategory: string): ArticleFormState {
  return {
    title: '',
    slug: '',
    summary: '',
    body: '',
    categorySlug: defaultCategory,
    tagsText: '',
    coverUrl: '',
    coverAlt: '',
    sourceName: '',
    sourceUrl: '',
    embedUrl: '',
    authorName: '',
    featured: false,
    scheduleAtLocal: '',
  };
}

export interface AdminEditorPageProps {
  client?: NewsApiClient;
}

export function AdminEditorPage({ client = defaultApiClient }: AdminEditorPageProps) {
  const { id } = useParams<{ id: string }>();
  const isNew = !id;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { idToken, expireSession } = useAdminAuth();

  const categoriesQuery = useCategoriesQuery(client);
  const categories = categoriesQuery.data?.categories ?? [];
  const defaultCategory = categories[0]?.slug ?? 'world';

  const articleQuery = useQuery({
    queryKey: ['admin', 'article', id],
    enabled: !isNew && Boolean(id) && Boolean(idToken),
    queryFn: async () => {
      const response = await client.adminGet(idToken ?? '', id ?? '');
      if (!response.ok && response.error.code === 'UNAUTHORIZED') {
        expireSession();
      }
      return unwrapApiResponse(response);
    },
  });

  const [form, setForm] = useState<ArticleFormState>(() => emptyForm(defaultCategory));
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [showPreview, setShowPreview] = useState(true);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(
    null,
  );

  useEffect(() => {
    if (articleQuery.data && loadedId !== articleQuery.data.id) {
      setForm(fromArticle(articleQuery.data));
      setLoadedId(articleQuery.data.id);
      setIsDirty(false);
    }
  }, [articleQuery.data, loadedId]);

  useEffect(() => {
    if (isNew && !form.categorySlug && categories[0]?.slug) {
      setForm((prev) => ({ ...prev, categorySlug: categories[0]!.slug }));
    }
  }, [isNew, form.categorySlug, categories]);

  useEffect(() => {
    if (!isDirty) {
      return;
    }
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  function updateField<K extends keyof ArticleFormState>(key: K, value: ArticleFormState[K]) {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'title' && isNew && !slugTouched) {
        next.slug = slugify(String(value));
      }
      return next;
    });
    setIsDirty(true);
  }

  function parseTags(): string[] {
    return form.tagsText
      .split(',')
      .map((tag) => tag.trim())
      .filter((tag) => tag.length > 0);
  }

  const saveMutation = useMutation({
    mutationFn: async (mode: 'draft' | 'publish' | 'schedule' | 'unpublish') => {
      if (!idToken) {
        expireSession();
        throw new ApiClientError('UNAUTHORIZED', 'Please sign in again to save your changes.');
      }

      const nowIso = new Date().toISOString();
      const scheduleIso = form.scheduleAtLocal
        ? new Date(form.scheduleAtLocal).toISOString()
        : nowIso;

      if (isNew) {
        const res = await client.adminCreate(idToken, {
          slug: form.slug.trim() || undefined,
          title: form.title.trim(),
          summary: form.summary.trim(),
          body: form.body,
          categorySlug: form.categorySlug,
          tags: parseTags(),
          coverUrl: form.coverUrl.trim(),
          coverAlt: form.coverAlt.trim(),
          sourceName: form.sourceName.trim(),
          sourceUrl: form.sourceUrl.trim(),
          embedUrl: form.embedUrl.trim(),
          authorName: form.authorName.trim(),
          status: mode === 'publish' || mode === 'schedule' ? 'published' : 'draft',
          featured: form.featured,
          publishedAt: mode === 'schedule' ? scheduleIso : nowIso,
        });
        if (!res.ok && res.error.code === 'UNAUTHORIZED') {
          expireSession();
        }
        return unwrapApiResponse(res);
      }

      const current = articleQuery.data;
      if (!current) {
        throw new Error('Article not loaded');
      }

      if (mode === 'unpublish') {
        const res = await client.adminUnpublish(idToken, {
          id: current.id,
          version: current.version,
        });
        if (!res.ok && res.error.code === 'UNAUTHORIZED') {
          expireSession();
        }
        return unwrapApiResponse(res);
      }

      const updateRes = await client.adminUpdate(idToken, {
        id: current.id,
        version: current.version,
        slug: current.status === 'published' ? undefined : form.slug.trim() || undefined,
        title: form.title.trim(),
        summary: form.summary.trim(),
        body: form.body,
        categorySlug: form.categorySlug,
        tags: parseTags(),
        coverUrl: form.coverUrl.trim(),
        coverAlt: form.coverAlt.trim(),
        sourceName: form.sourceName.trim(),
        sourceUrl: form.sourceUrl.trim(),
        embedUrl: form.embedUrl.trim(),
        authorName: form.authorName.trim(),
        featured: form.featured,
      });
      if (!updateRes.ok && updateRes.error.code === 'UNAUTHORIZED') {
        expireSession();
      }
      const updated = unwrapApiResponse(updateRes);

      if (mode === 'publish' || mode === 'schedule') {
        const pubRes = await client.adminPublish(idToken, {
          id: updated.id,
          version: updated.version,
          publishedAt: mode === 'schedule' ? scheduleIso : nowIso,
        });
        if (!pubRes.ok && pubRes.error.code === 'UNAUTHORIZED') {
          expireSession();
        }
        return unwrapApiResponse(pubRes);
      }

      return updated;
    },
    onSuccess: (saved) => {
      setIsDirty(false);
      setFeedback({
        kind: 'success',
        message: `Saved "${saved.title}" (v${saved.version}, ${saved.status}).`,
      });
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
      void queryClient.invalidateQueries({ queryKey: ['home'] });
      void queryClient.invalidateQueries({ queryKey: ['list'] });
      void queryClient.invalidateQueries({ queryKey: ['article', saved.slug] });

      if (isNew) {
        navigate(`/admin/edit/${saved.id}`, { replace: true });
      } else {
        queryClient.setQueryData(['admin', 'article', saved.id], saved);
        setForm(fromArticle(saved));
      }
    },
    onError: (error) => {
      setFeedback({
        kind: 'error',
        message: error instanceof Error ? error.message : 'Unable to save article',
      });
    },
  });

  function handleBackClick() {
    if (isDirty && !window.confirm('You have unsaved changes. Leave without saving?')) {
      return;
    }
    navigate('/admin');
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    saveMutation.mutate('draft');
  }

  if (!isNew && articleQuery.isPending && !loadedId) {
    return (
      <div role="status" className="rounded-lg border border-stone-200 bg-white p-6 text-sm text-stone-600">
        Loading article editor...
      </div>
    );
  }

  if (!isNew && articleQuery.isError && !loadedId) {
    return (
      <ErrorState
        message={articleQuery.error instanceof Error ? articleQuery.error.message : undefined}
        onRetry={() => {
          void articleQuery.refetch();
        }}
      />
    );
  }

  const currentArticle = articleQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleBackClick}
            className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium text-stone-800 hover:bg-stone-50"
          >
            ← Back to Articles
          </button>
          <h1 className="font-serif text-2xl font-bold text-stone-900">
            {isNew ? 'New Article' : `Edit Article (v${currentArticle?.version ?? 1})`}
          </h1>
        </div>

        <button
          type="button"
          onClick={() => setShowPreview((prev) => !prev)}
          className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium text-stone-800 hover:bg-stone-50"
        >
          {showPreview ? 'Hide Preview' : 'Show Preview'}
        </button>
      </div>

      {feedback && (
        <div
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          className={`rounded-md border p-3 text-sm ${
            feedback.kind === 'error'
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          {feedback.message}
        </div>
      )}

      <form onSubmit={handleFormSubmit} className="space-y-6">
        <div className="grid gap-4 rounded-xl border border-stone-200 bg-white p-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="editor-title" className="block text-sm font-medium text-stone-800">
              Title
            </label>
            <input
              id="editor-title"
              type="text"
              required
              maxLength={150}
              value={form.title}
              onChange={(e) => updateField('title', e.target.value)}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900"
            />
          </div>

          <div>
            <label htmlFor="editor-slug" className="block text-sm font-medium text-stone-800">
              Slug
            </label>
            <input
              id="editor-slug"
              type="text"
              maxLength={160}
              disabled={currentArticle?.status === 'published'}
              value={form.slug}
              onChange={(e) => {
                setSlugTouched(true);
                updateField('slug', e.target.value);
              }}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 disabled:bg-stone-100"
            />
          </div>

          <div>
            <label htmlFor="editor-category" className="block text-sm font-medium text-stone-800">
              Category
            </label>
            <select
              id="editor-category"
              value={form.categorySlug}
              onChange={(e) => updateField('categorySlug', e.target.value)}
              className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900"
            >
              {categories.map((cat) => (
                <option key={cat.slug} value={cat.slug}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="editor-summary" className="block text-sm font-medium text-stone-800">
              Summary ({form.summary.length}/300)
            </label>
            <textarea
              id="editor-summary"
              required
              maxLength={300}
              rows={2}
              value={form.summary}
              onChange={(e) => updateField('summary', e.target.value)}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900"
            />
          </div>

          <div>
            <label htmlFor="editor-cover-url" className="block text-sm font-medium text-stone-800">
              Cover Image URL (HTTPS, optional)
            </label>
            <input
              id="editor-cover-url"
              type="url"
              value={form.coverUrl}
              onChange={(e) => updateField('coverUrl', e.target.value)}
              placeholder="https://..."
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900"
            />
          </div>

          <div>
            <label htmlFor="editor-cover-alt" className="block text-sm font-medium text-stone-800">
              Cover Alt Text (optional)
            </label>
            <input
              id="editor-cover-alt"
              type="text"
              maxLength={240}
              value={form.coverAlt}
              onChange={(e) => updateField('coverAlt', e.target.value)}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900"
            />
          </div>

          <div>
            <label htmlFor="editor-source-name" className="block text-sm font-medium text-stone-800">
              Source Name (optional)
            </label>
            <input
              id="editor-source-name"
              type="text"
              maxLength={120}
              value={form.sourceName}
              onChange={(e) => updateField('sourceName', e.target.value)}
              placeholder="e.g. Smashing Magazine"
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900"
            />
          </div>

          <div>
            <label htmlFor="editor-source-url" className="block text-sm font-medium text-stone-800">
              Source URL (HTTPS, optional)
            </label>
            <input
              id="editor-source-url"
              type="url"
              value={form.sourceUrl}
              onChange={(e) => updateField('sourceUrl', e.target.value)}
              placeholder="https://..."
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="editor-embed-url" className="block text-sm font-medium text-stone-800">
              Embed URL (YouTube or X)
            </label>
            <input
              id="editor-embed-url"
              type="url"
              value={form.embedUrl}
              onChange={(e) => updateField('embedUrl', e.target.value)}
              placeholder="https://www.youtube.com/watch?v=... or https://x.com/.../status/..."
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900"
            />
          </div>

          <div>
            <label htmlFor="editor-author" className="block text-sm font-medium text-stone-800">
              Author Name
            </label>
            <input
              id="editor-author"
              type="text"
              required
              maxLength={120}
              value={form.authorName}
              onChange={(e) => updateField('authorName', e.target.value)}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900"
            />
          </div>

          <div>
            <label htmlFor="editor-tags" className="block text-sm font-medium text-stone-800">
              Tags (comma separated)
            </label>
            <input
              id="editor-tags"
              type="text"
              value={form.tagsText}
              onChange={(e) => updateField('tagsText', e.target.value)}
              placeholder="ai, policy, markets"
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900"
            />
          </div>

          <div className="flex items-center gap-2 pt-2">
            <input
              id="editor-featured"
              type="checkbox"
              checked={form.featured}
              onChange={(e) => updateField('featured', e.target.checked)}
              className="h-4 w-4 rounded border-stone-300"
            />
            <label htmlFor="editor-featured" className="text-sm font-medium text-stone-800">
              Featured post on home page
            </label>
          </div>

          <div>
            <label htmlFor="editor-schedule" className="block text-sm font-medium text-stone-800">
              Schedule Publish Date/Time (local)
            </label>
            <input
              id="editor-schedule"
              type="datetime-local"
              value={form.scheduleAtLocal}
              onChange={(e) => updateField('scheduleAtLocal', e.target.value)}
              className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900"
            />
          </div>
        </div>

        <div className={`grid gap-6 ${showPreview ? 'lg:grid-cols-2' : ''}`}>
          <div className="rounded-xl border border-stone-200 bg-white p-4">
            <label htmlFor="editor-body" className="block text-sm font-medium text-stone-800">
              Body (Markdown, {form.body.length}/45,000)
            </label>
            <textarea
              id="editor-body"
              required
              maxLength={45000}
              rows={16}
              value={form.body}
              onChange={(e) => updateField('body', e.target.value)}
              className="mt-2 w-full rounded-md border border-stone-300 p-3 font-mono text-sm text-stone-900"
            />
          </div>

          {showPreview && (
            <section
              aria-label="Markdown preview"
              className="rounded-xl border border-stone-200 bg-white p-5"
            >
              <h2 className="mb-3 border-b border-stone-200 pb-2 text-xs font-semibold uppercase tracking-wider text-stone-500">
                Markdown Preview
              </h2>
              {form.embedUrl.trim() &&
                (parseEmbedUrl(form.embedUrl.trim()) ? (
                  <EmbedPlayer url={form.embedUrl.trim()} className="mb-6" />
                ) : (
                  <p className="mb-4 text-xs text-amber-700">
                    Embed URL must be a valid https:// YouTube or X post URL.
                  </p>
                ))}
              <div className="space-y-4 text-base leading-relaxed text-stone-800 [&_blockquote]:border-l-4 [&_blockquote]:border-stone-300 [&_blockquote]:pl-4 [&_blockquote]:italic [&_h2]:mt-6 [&_h2]:font-serif [&_h2]:text-2xl [&_h2]:font-bold [&_h3]:mt-4 [&_h3]:font-serif [&_h3]:text-xl [&_h3]:font-bold [&_li]:ml-6 [&_li]:list-disc [&_p]:leading-7">
                <ReactMarkdown skipHtml>
                  {form.body || '*Start writing Markdown to preview...*'}
                </ReactMarkdown>
              </div>
            </section>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-stone-200 bg-white p-4">
          <button
            type="submit"
            disabled={saveMutation.isPending}
            className="rounded-md border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-900 hover:bg-stone-50 disabled:opacity-50"
          >
            Save Draft
          </button>

          <button
            type="button"
            disabled={saveMutation.isPending}
            onClick={() => saveMutation.mutate('publish')}
            className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50"
          >
            Publish Now
          </button>

          <button
            type="button"
            disabled={saveMutation.isPending || !form.scheduleAtLocal}
            onClick={() => saveMutation.mutate('schedule')}
            className="rounded-md border border-amber-600 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50"
          >
            Schedule
          </button>

          {!isNew && currentArticle?.status === 'published' && (
            <button
              type="button"
              disabled={saveMutation.isPending}
              onClick={() => saveMutation.mutate('unpublish')}
              className="ml-auto rounded-md border border-red-300 bg-red-50 px-4 py-2 text-sm font-medium text-red-800 hover:bg-red-100 disabled:opacity-50"
            >
              Unpublish
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
