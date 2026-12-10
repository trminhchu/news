// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNewsApiClient, type NewsApiClient } from '@news/shared';
import { AdminApp } from './AdminApp';

afterEach(() => {
  cleanup();
});

function renderAdmin(
  client: NewsApiClient,
  initialEntry = '/admin',
  initialToken: string | null = null,
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route
            path="/admin/*"
            element={<AdminApp client={client} initialToken={initialToken} />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('AdminApp', () => {
  it('shows sign-in panel when unauthenticated', () => {
    const client = createNewsApiClient();
    renderAdmin(client, '/admin', null);
    expect(screen.getByRole('heading', { name: 'Editor Sign-In' })).toBeInTheDocument();
  });

  it('lists articles when authenticated and preserves draft on token expiry', async () => {
    const baseClient = createNewsApiClient();
    const expiredCreate = vi.fn<NewsApiClient['adminCreate']>().mockResolvedValueOnce({
      ok: false,
      error: { code: 'UNAUTHORIZED', message: 'Google ID token has expired' },
    });

    const client: NewsApiClient = {
      ...baseClient,
      adminCreate: expiredCreate,
    };

    const user = userEvent.setup();
    renderAdmin(client, '/admin', 'valid-token');

    expect(await screen.findByRole('heading', { name: 'Manage Articles' })).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: '+ New Article' }));
    expect(await screen.findByRole('heading', { name: 'New Article' })).toBeInTheDocument();

    const titleInput = screen.getByLabelText('Title');
    const summaryInput = screen.getByLabelText(/Summary/i);
    const coverUrlInput = screen.getByLabelText(/Cover Image URL/i);
    const coverAltInput = screen.getByLabelText(/Cover Alt Text/i);
    const authorInput = screen.getByLabelText('Author Name');
    const bodyInput = screen.getByLabelText(/Body \(Markdown/i);

    await user.type(titleInput, 'Preserved Draft Title');
    await user.type(summaryInput, 'Draft summary text');
    await user.type(coverUrlInput, 'https://images.example.com/draft.jpg');
    await user.type(coverAltInput, 'Draft cover alt');
    await user.type(authorInput, 'Editor Name');
    await user.type(bodyInput, '## Draft Heading');

    // Preview shows live Markdown
    expect(screen.getByRole('region', { name: 'Markdown preview' })).toHaveTextContent(
      'Draft Heading',
    );

    await user.click(screen.getByRole('button', { name: 'Save Draft' }));

    expect(
      await screen.findByText(/Your session expired\. Sign in again to continue/i),
    ).toBeInTheDocument();

    // Draft fields are still preserved
    expect(screen.getByLabelText('Title')).toHaveValue('Preserved Draft Title');
    expect(screen.getByLabelText(/Body \(Markdown/i)).toHaveValue('## Draft Heading');
  });

  it('allows creating a post without cover image and with source attribution', async () => {
    const client = createNewsApiClient();
    const user = userEvent.setup();
    renderAdmin(client, '/admin/new', 'valid-token');

    expect(await screen.findByRole('heading', { name: 'New Article' })).toBeInTheDocument();

    await user.type(screen.getByLabelText('Title'), 'No Cover Blog Post');
    await user.type(screen.getByLabelText(/Summary/i), 'Summary without cover image');
    await user.type(screen.getByLabelText(/Source Name/i), 'Dev Blog');
    await user.type(screen.getByLabelText(/Source URL/i), 'https://devblog.example.com/post');
    await user.type(
      screen.getByLabelText(/Embed URL \(YouTube or X\)/i),
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    );
    await user.type(screen.getByLabelText('Author Name'), 'Minh Tran');
    await user.type(screen.getByLabelText(/Body \(Markdown/i), 'Post body content');

    expect(screen.getByTitle('Embedded YouTube video')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Save Draft' }));

    expect(await screen.findByText(/Saved "No Cover Blog Post"/i)).toBeInTheDocument();

    const listRes = await client.adminList('valid-token');
    expect(listRes.ok).toBe(true);
    if (listRes.ok) {
      const saved = listRes.data.items.find((item) => item.title === 'No Cover Blog Post');
      expect(saved?.embedUrl).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    }
  });
});
