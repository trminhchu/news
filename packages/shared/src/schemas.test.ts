import { describe, expect, it } from 'vitest';
import {
  articleSchema,
  articleSummarySchema,
  categorySchema,
  createArticleInputSchema,
  isPublicArticle,
  updateArticleInputSchema,
} from './schemas.js';

const validArticle = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  slug: 'vietnam-grid-upgrade',
  title: 'Vietnam Grid Upgrade Accelerates Clean Energy Adoption',
  summary: 'New transmission lines connect wind and solar capacity across southern provinces.',
  body: '## Overview\n\nTransmission upgrades reduce curtailment and improve reliability.',
  categorySlug: 'energy',
  tags: ['grid', 'solar', 'wind'],
  coverUrl: 'https://images.example.com/grid-upgrade.jpg',
  coverAlt: 'High-voltage transmission towers at sunset',
  authorName: 'Minh Tran',
  status: 'published' as const,
  featured: true,
  publishedAt: '2026-11-01T08:00:00Z',
  createdAt: '2026-10-31T12:00:00Z',
  updatedAt: '2026-11-01T08:00:00Z',
  version: 1,
};

describe('shared schemas', () => {
  it('validates a complete article and omits body for summaries', () => {
    const parsed = articleSchema.safeParse(validArticle);
    expect(parsed.success).toBe(true);

    const summary = articleSummarySchema.safeParse(validArticle);
    expect(summary.success).toBe(true);
    if (summary.success) {
      expect('body' in summary.data).toBe(false);
    }
  });

  it('rejects non-https coverUrl and oversized bodies', () => {
    const badUrl = articleSchema.safeParse({
      ...validArticle,
      coverUrl: 'http://images.example.com/grid-upgrade.jpg',
    });
    expect(badUrl.success).toBe(false);

    const oversizedBody = articleSchema.safeParse({
      ...validArticle,
      body: 'a'.repeat(45001),
    });
    expect(oversizedBody.success).toBe(false);
  });

  it('evaluates public visibility only for published articles with publishedAt <= now', () => {
    const nowMs = Date.parse('2026-12-08T12:00:00Z');
    expect(isPublicArticle(validArticle, nowMs)).toBe(true);
    expect(
      isPublicArticle({ status: 'draft', publishedAt: '2026-11-01T08:00:00Z' }, nowMs),
    ).toBe(false);
    expect(
      isPublicArticle({ status: 'published', publishedAt: '2026-12-09T08:00:00Z' }, nowMs),
    ).toBe(false);
  });

  it('validates create and update payloads', () => {
    const created = createArticleInputSchema.safeParse({
      title: 'Draft Story',
      summary: 'Short summary for draft story.',
      body: 'Body text',
      categorySlug: 'world',
      tags: ['world'],
      coverUrl: 'https://images.example.com/world.jpg',
      coverAlt: 'Global map graphic',
      authorName: 'Lan Nguyen',
      status: 'draft',
      featured: false,
      publishedAt: '2026-12-08T00:00:00Z',
    });
    expect(created.success).toBe(true);

    const invalidUpdate = updateArticleInputSchema.safeParse({
      id: validArticle.id,
      version: 0,
    });
    expect(invalidUpdate.success).toBe(false);
  });

  it('validates category items', () => {
    expect(categorySchema.safeParse({ slug: 'tech', name: 'Technology', order: 1 }).success).toBe(
      true,
    );
  });

  it('allows omitting cover image and accepts optional source fields', () => {
    const parsed = articleSchema.safeParse({
      ...validArticle,
      coverUrl: '',
      coverAlt: '',
      sourceName: 'Dev Blog',
      sourceUrl: 'https://devblog.example.com/original-post',
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.coverUrl).toBe('');
      expect(parsed.data.coverAlt).toBe('');
      expect(parsed.data.sourceName).toBe('Dev Blog');
      expect(parsed.data.sourceUrl).toBe('https://devblog.example.com/original-post');
    }

    const badSourceUrl = articleSchema.safeParse({
      ...validArticle,
      sourceUrl: 'http://devblog.example.com/not-https',
    });
    expect(badSourceUrl.success).toBe(false);
  });

  it('defaults embedUrl to empty string and validates YouTube/X embed URLs', () => {
    const withDefault = articleSchema.safeParse(validArticle);
    expect(withDefault.success).toBe(true);
    if (withDefault.success) {
      expect(withDefault.data.embedUrl).toBe('');
    }

    const withYouTube = articleSchema.safeParse({
      ...validArticle,
      embedUrl: 'https://youtu.be/dQw4w9WgXcQ',
    });
    expect(withYouTube.success).toBe(true);

    const withX = articleSchema.safeParse({
      ...validArticle,
      embedUrl: 'https://x.com/OpenAI/status/1234567890123456789',
    });
    expect(withX.success).toBe(true);

    const invalidEmbed = articleSchema.safeParse({
      ...validArticle,
      embedUrl: 'https://vimeo.com/123456789',
    });
    expect(invalidEmbed.success).toBe(false);
  });
});
