// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNewsApiClient, type Editor, type NewsApiClient } from '@news/shared';
import { AdminApp } from './AdminApp';

const TEST_EDITOR: Editor = {
  email: 'editor@news.example.com',
  name: 'Test Editor',
  role: 'admin',
  active: true,
};

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
});

function renderAdmin(
  client: NewsApiClient,
  initialEntry = '/admin',
  initialEditor: Editor | null = null,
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
            element={<AdminApp client={client} initialEditor={initialEditor} />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('AdminApp', () => {
  it('shows sign-in panel when unauthenticated', async () => {
    const client = createNewsApiClient();
    renderAdmin(client, '/admin', null);
    expect(await screen.findByRole('heading', { name: 'Editor Sign-In' })).toBeInTheDocument();
  });

  it('restores admin session on reload when adminSession returns active editor', async () => {
    const baseClient = createNewsApiClient();
    const client: NewsApiClient = {
      ...baseClient,
      adminSession: vi.fn<NewsApiClient['adminSession']>().mockResolvedValueOnce({
        ok: true,
        data: {
          editor: TEST_EDITOR,
          expiresAt: '2026-12-17T12:00:00Z',
        },
      }),
      adminList: vi.fn<NewsApiClient['adminList']>().mockResolvedValueOnce({
        ok: true,
        data: { items: [], total: 0, page: 1, pageSize: 20 },
      }),
    };

    renderAdmin(client, '/admin', null);

    expect(await screen.findByRole('heading', { name: 'Manage Articles' })).toBeInTheDocument();
    expect(screen.getByText(/Test Editor \(editor@news\.example\.com\)/)).toBeInTheDocument();
  });

  it('signs in with mock session, signs out, and clears session', async () => {
    const client = createNewsApiClient();
    const user = userEvent.setup();
    renderAdmin(client, '/admin', null);

    const mockSignInBtn = await screen.findByRole('button', { name: 'Use Mock Editor Session' });
    await user.click(mockSignInBtn);

    expect(await screen.findByRole('heading', { name: 'Manage Articles' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { name: 'Editor Sign-In' })).toBeInTheDocument();
  });

  it('lists articles when authenticated and preserves draft on token expiry', async () => {
    const baseClient = createNewsApiClient();
    const expiredCreate = vi.fn<NewsApiClient['adminCreate']>().mockResolvedValueOnce({
      ok: false,
      error: { code: 'UNAUTHORIZED', message: 'Invalid or expired session token' },
    });

    const client: NewsApiClient = {
      ...baseClient,
      adminCreate: expiredCreate,
    };

    const user = userEvent.setup();
    renderAdmin(client, '/admin', TEST_EDITOR);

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
    await client.adminLogin('test-token');
    const user = userEvent.setup();
    renderAdmin(client, '/admin/new', TEST_EDITOR);

    expect(await screen.findByRole('heading', { name: 'New Article' })).toBeInTheDocument();

    await user.type(screen.getByLabelText('Title'), 'No Cover Blog Post');
    await user.type(screen.getByLabelText(/Summary/i), 'Summary without cover image');
    await user.type(screen.getByLabelText(/Source Name/i), 'Dev Blog');
    await user.type(screen.getByLabelText(/Source URL/i), 'https://devblog.example.com/post');
    await user.type(screen.getByLabelText('Author Name'), 'Minh Tran');
    await user.type(screen.getByLabelText(/Body \(Markdown/i), 'Post body content');

    await user.click(screen.getByRole('button', { name: 'Save Draft' }));

    expect(await screen.findByText(/Saved "No Cover Blog Post"/i)).toBeInTheDocument();
  });
});
