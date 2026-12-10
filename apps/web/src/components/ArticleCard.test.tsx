// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import type { ArticleSummary } from '@news/shared';
import { ArticleCard } from './ArticleCard';

afterEach(() => {
  cleanup();
});

const baseArticle: ArticleSummary = {
  id: 'art-1',
  slug: 'new-era-coming',
  title: 'New era coming!',
  summary: 'A new site purpose.',
  categorySlug: 'technology',
  tags: [],
  authorName: 'Churiah',
  coverUrl: 'https://example.com/cover.jpg',
  coverAlt: 'Example cover image',
  sourceName: '',
  sourceUrl: '',
  embedUrl: '',
  status: 'published',
  featured: false,
  publishedAt: '2026-12-10T08:00:00.000Z',
  createdAt: '2026-12-10T08:00:00.000Z',
  updatedAt: '2026-12-10T08:00:00.000Z',
  version: 1,
};

function renderCard(article: ArticleSummary, categoryName?: string) {
  return render(
    <MemoryRouter>
      <ArticleCard article={article} categoryName={categoryName} />
    </MemoryRouter>,
  );
}

describe('ArticleCard', () => {
  it('renders the cover image when coverUrl is provided', () => {
    renderCard(baseArticle, 'Technology');

    const img = screen.getByRole('img', { name: 'Example cover image' });
    expect(img).toHaveAttribute('src', 'https://example.com/cover.jpg');
    expect(img.closest('a')).toHaveClass('aspect-[16/9]');
  });

  it('renders a 16:9 editorial placeholder when coverUrl is empty', () => {
    renderCard({ ...baseArticle, coverUrl: '', coverAlt: '' }, 'Technology');

    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    const [coverLink] = screen.getAllByRole('link', { name: 'New era coming!' });
    expect(coverLink).toHaveClass('aspect-[16/9]');
    expect(screen.getByText('By Churiah')).toBeInTheDocument();
  });

  it('falls back to the placeholder when the cover image fails to load', () => {
    renderCard(baseArticle, 'Technology');

    const img = screen.getByRole('img', { name: 'Example cover image' });
    fireEvent.error(img);

    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    const [coverLink] = screen.getAllByRole('link', { name: 'New era coming!' });
    expect(coverLink).toHaveClass('aspect-[16/9]');
  });
});
