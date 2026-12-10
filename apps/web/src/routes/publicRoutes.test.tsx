// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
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

    expect(await screen.findByText('No stories published yet')).toBeInTheDocument();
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
      expect(screen.getByRole('region', { name: /featured story/i })).toBeInTheDocument();
    });
    expect(getHomeSpy).toHaveBeenCalledTimes(2);
  });

  it('renders home hero eagerly and cards lazily, then navigates to article with Markdown', async () => {
    const client = createNewsApiClient();
    const user = userEvent.setup();
    renderWithRouter(client, ['/']);

    const heroRegion = await screen.findByRole('region', { name: /featured story/i });
    const heroImg = heroRegion.querySelector('img');
    expect(heroImg).toHaveAttribute('loading', 'eager');

    const latestHeading = screen.getByRole('heading', { name: 'Latest News' });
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
});
