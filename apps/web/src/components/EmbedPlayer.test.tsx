// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { EmbedPlayer } from './EmbedPlayer';

afterEach(() => {
  cleanup();
});

describe('EmbedPlayer', () => {
  it('renders a YouTube iframe for a valid YouTube URL', () => {
    render(<EmbedPlayer url="https://www.youtube.com/watch?v=dQw4w9WgXcQ" />);

    const iframe = screen.getByTitle('Embedded YouTube video');
    expect(iframe).toBeInTheDocument();
    expect(iframe).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
    expect(iframe).toHaveAttribute('loading', 'lazy');
  });

  it('renders an X iframe and fallback link for a valid X post URL', () => {
    render(<EmbedPlayer url="https://x.com/OpenAI/status/1234567890123456789" />);

    const iframe = screen.getByTitle('Embedded X post');
    expect(iframe).toBeInTheDocument();
    expect(iframe).toHaveAttribute(
      'src',
      'https://platform.twitter.com/embed/Tweet.html?id=1234567890123456789',
    );
    expect(iframe).toHaveAttribute('loading', 'lazy');

    const link = screen.getByRole('link', { name: 'View post on X' });
    expect(link).toHaveAttribute('href', 'https://x.com/OpenAI/status/1234567890123456789');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('renders nothing for empty or invalid URLs', () => {
    const { container: emptyContainer } = render(<EmbedPlayer url="" />);
    expect(emptyContainer).toBeEmptyDOMElement();

    const { container: invalidContainer } = render(
      <EmbedPlayer url="https://example.com/not-supported" />,
    );
    expect(invalidContainer).toBeEmptyDOMElement();
  });
});
