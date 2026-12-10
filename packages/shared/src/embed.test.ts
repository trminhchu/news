import { describe, expect, it } from 'vitest';
import { parseEmbedUrl } from './embed.js';

describe('parseEmbedUrl', () => {
  it('parses YouTube watch URLs with v as first or subsequent query param', () => {
    expect(parseEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toEqual({
      provider: 'youtube',
      id: 'dQw4w9WgXcQ',
      embedSrc: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
      canonicalUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    });

    expect(parseEmbedUrl('  https://m.youtube.com/watch?si=abc123&v=dQw4w9WgXcQ&t=42s  ')).toEqual({
      provider: 'youtube',
      id: 'dQw4w9WgXcQ',
      embedSrc: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
      canonicalUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    });

    expect(parseEmbedUrl('HTTPS://YOUTUBE.COM/watch?v=AbC_123-xyZ#t=10')).toEqual({
      provider: 'youtube',
      id: 'AbC_123-xyZ',
      embedSrc: 'https://www.youtube-nocookie.com/embed/AbC_123-xyZ',
      canonicalUrl: 'https://www.youtube.com/watch?v=AbC_123-xyZ',
    });
  });

  it('parses youtu.be, shorts, and embed YouTube URLs', () => {
    expect(parseEmbedUrl('https://youtu.be/dQw4w9WgXcQ?si=share#t=5')).toEqual({
      provider: 'youtube',
      id: 'dQw4w9WgXcQ',
      embedSrc: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
      canonicalUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    });

    expect(parseEmbedUrl('https://www.youtube.com/shorts/abc123_XY-9?feature=share')).toEqual({
      provider: 'youtube',
      id: 'abc123_XY-9',
      embedSrc: 'https://www.youtube-nocookie.com/embed/abc123_XY-9',
      canonicalUrl: 'https://www.youtube.com/watch?v=abc123_XY-9',
    });

    expect(parseEmbedUrl('https://youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0')).toEqual({
      provider: 'youtube',
      id: 'dQw4w9WgXcQ',
      embedSrc: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
      canonicalUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    });
  });

  it('parses X and Twitter status URLs', () => {
    expect(parseEmbedUrl('https://x.com/OpenAI/status/1234567890123456789')).toEqual({
      provider: 'x',
      id: '1234567890123456789',
      embedSrc: 'https://platform.twitter.com/embed/Tweet.html?id=1234567890123456789',
      canonicalUrl: 'https://x.com/OpenAI/status/1234567890123456789',
    });

    expect(parseEmbedUrl('https://www.x.com/user_1/status/1234567890?s=20')).toEqual({
      provider: 'x',
      id: '1234567890',
      embedSrc: 'https://platform.twitter.com/embed/Tweet.html?id=1234567890',
      canonicalUrl: 'https://x.com/user_1/status/1234567890',
    });

    expect(parseEmbedUrl('https://twitter.com/jack/status/2012345/photo/1')).toEqual({
      provider: 'x',
      id: '2012345',
      embedSrc: 'https://platform.twitter.com/embed/Tweet.html?id=2012345',
      canonicalUrl: 'https://x.com/jack/status/2012345',
    });

    expect(
      parseEmbedUrl('HTTPS://MOBILE.TWITTER.COM/news_desk/status/9876543210/video/2?s=20#top'),
    ).toEqual({
      provider: 'x',
      id: '9876543210',
      embedSrc: 'https://platform.twitter.com/embed/Tweet.html?id=9876543210',
      canonicalUrl: 'https://x.com/news_desk/status/9876543210',
    });
  });

  it('rejects empty, insecure, unsupported, or malformed URLs', () => {
    const invalidInputs = [
      '',
      '   ',
      'http://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'http://x.com/OpenAI/status/1234567890',
      'javascript:alert(1)',
      'https://vimeo.com/123456789',
      'https://www.youtube.com/watch?v=short',
      'https://www.youtube.com/watch?v=toolong123456',
      'https://www.youtube.com/watch?av=dQw4w9WgXcQ',
      'https://youtu.be/dQw4w9WgXcQextra',
      'https://x.com/OpenAI',
      'https://x.com/OpenAI/status/1234',
      'https://x.com/OpenAI/status/12345abc',
      'https://x.com/username_too_long_123/status/1234567890',
    ];

    for (const input of invalidInputs) {
      expect(parseEmbedUrl(input)).toBeNull();
    }
  });
});
