// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNewsApiClient, type NewsApiClient } from '@news/shared';
import { AppRoutes } from '../App';
import { ApiClientError } from '../lib/api';
import { shouldRetryQuery } from '../lib/queries';

afterEach(() => {
  cleanup();
});

function renderWithRouter(client: NewsApiClient, initialEntries: string[] = ['/']) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={initialEntries}>
        <AppRoutes client={client} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('shouldRetryQuery', () => {
  it('retries up to 2 times for BUSY and INTERNAL errors, and skips BAD_REQUEST/NOT_FOUND', () => {
    expect(shouldRetryQuery(0, new ApiClientError('BUSY', 'Busy'))).toBe(true);
    expect(shouldRetryQuery(1, new ApiClientError('INTERNAL', 'Network error'))).toBe(true);
    expect(shouldRetryQuery(2, new ApiClientError('BUSY', 'Busy'))).toBe(false);
    expect(shouldRetryQuery(0, new ApiClientError('NOT_FOUND', 'Missing'))).toBe(false);
    expect(shouldRetryQuery(0, new ApiClientError('BAD_REQUEST', 'Invalid'))).toBe(false);
  });
});

describe('Public frontend states', () => {
  it('renders loading skeleton while home data is pending', () => {
    const baseClient = createNewsApiClient();
    const pendingClient: NewsApiClient = {
      ...baseClient,
      getHome: () => new Promise(() => undefined),
    };

    renderWithRouter(pendingClient, ['/']);
    expect(screen.getByRole('status', { name: /loading articles/i })).toBeInTheDocument();
  });

  it('renders empty state when home has no articles', async () => {
    const emptyClient = createNewsApiClient({ seedArticles: [] });
    renderWithRouter(emptyClient, ['/']);

    expect(await screen.findByText('No posts published yet')).toBeInTheDocument();
  });

  it('renders error state and recovers on retry', async () => {
    const baseClient = createNewsApiClient();
    const getHomeSpy = vi
      .fn<NewsApiClient['getHome']>()
      .mockResolvedValueOnce({
        ok: false,
        error: { code: 'BUSY', message: 'Server busy, please retry' },
      })
      .mockImplementationOnce(() => baseClient.getHome());

    const flakyClient: NewsApiClient = {
      ...baseClient,
      getHome: getHomeSpy,
    };

    const user = userEvent.setup();
    renderWithRouter(flakyClient, ['/']);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Server busy, please retry');

    await user.click(screen.getByRole('button', { name: /try again/i }));

    await waitFor(() => {
      expect(screen.getByRole('region', { name: /featured post/i })).toBeInTheDocument();
    });
    expect(getHomeSpy).toHaveBeenCalledTimes(2);
  });

  it('renders home hero eagerly and cards lazily, then navigates to article with Markdown', async () => {
    const client = createNewsApiClient();
    const user = userEvent.setup();
    renderWithRouter(client, ['/']);

    const heroRegion = await screen.findByRole('region', { name: /featured post/i });
    const heroImg = heroRegion.querySelector('img');
    expect(heroImg).toHaveAttribute('loading', 'eager');

    const latestHeading = screen.getByRole('heading', { name: 'Latest Posts' });
    const latestSection = latestHeading.closest('section');
    const cardImgs = latestSection?.querySelectorAll('img') ?? [];
    expect(cardImgs.length).toBeGreaterThan(0);
    for (const img of cardImgs) {
      expect(img).toHaveAttribute('loading', 'lazy');
    }

    const heroLink = heroRegion.querySelector('h2 a');
    expect(heroLink).not.toBeNull();
    const heroTitle = heroLink!.textContent ?? '';
    await user.click(heroLink!);

    expect(await screen.findByRole('heading', { level: 1, name: heroTitle })).toBeInTheDocument();
  });

  it('renders category empty state and 404 route', async () => {
    const client = createNewsApiClient();
    renderWithRouter(client, ['/category/nonexistent-category']);

    expect(await screen.findByText('No articles in this category')).toBeInTheDocument();

    cleanup();
    renderWithRouter(client, ['/this-route-does-not-exist']);
    expect(await screen.findByText('404 — Page not found')).toBeInTheDocument();
  });

  it('renders search results for matching query', async () => {
    const client = createNewsApiClient();
    renderWithRouter(client, ['/search?q=energy']);

    expect(await screen.findByRole('heading', { name: /search results for "energy"/i })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getAllByRole('article').length).toBeGreaterThan(0);
    });
  });

  it('renders article without cover image and displays source section when present', async () => {
    const client = createNewsApiClient();
    const created = await client.adminCreate('dev-token', {
      title: 'Post Without Cover Image',
      summary: 'A blog post with no cover image and a source link.',
      body: 'Body content here.',
      categorySlug: 'technology',
      tags: ['blog'],
      coverUrl: '',
      coverAlt: '',
      sourceName: 'Original Engineering Blog',
      sourceUrl: 'https://original.example.com/post',
      authorName: 'Minh Tran',
      status: 'published',
      featured: false,
      publishedAt: '2026-12-01T10:00:00Z',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    renderWithRouter(client, [`/article/${created.data.slug}`]);

    const heading = await screen.findByRole('heading', {
      level: 1,
      name: 'Post Without Cover Image',
    });
    expect(heading).toBeInTheDocument();
    const mainArticle = heading.closest('article');
    expect(mainArticle).not.toBeNull();
    expect(within(mainArticle!).queryByRole('img')).not.toBeInTheDocument();

    const sourceAside = screen.getByRole('complementary', { name: 'Post source' });
    expect(sourceAside).toHaveTextContent('Source:');
    const sourceLink = screen.getByRole('link', { name: 'Original Engineering Blog' });
    expect(sourceLink).toHaveAttribute('href', 'https://original.example.com/post');
  });

  it('renders embedded YouTube iframe when article has embedUrl', async () => {
    const client = createNewsApiClient();
    const created = await client.adminCreate('dev-token', {
      title: 'Post With YouTube Embed',
      summary: 'A blog post with an embedded YouTube video.',
      body: 'Video discussion below.',
      categorySlug: 'technology',
      tags: ['video'],
      coverUrl: '',
      coverAlt: '',
      sourceName: '',
      sourceUrl: '',
      embedUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      authorName: 'Minh Tran',
      status: 'published',
      featured: false,
      publishedAt: '2026-12-01T10:00:00Z',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    renderWithRouter(client, [`/article/${created.data.slug}`]);

    const iframe = await screen.findByTitle('Embedded YouTube video');
    expect(iframe).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  });
});
