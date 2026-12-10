export type EmbedProvider = 'youtube' | 'x';

export interface ParsedEmbed {
  provider: EmbedProvider;
  id: string;
  embedSrc: string;
  canonicalUrl: string;
}

const YOUTUBE_ID_PATTERN = '([A-Za-z0-9_-]{11})';

const YOUTUBE_WATCH_REGEX = new RegExp(
  `^https:\\/\\/(?:www\\.|m\\.)?youtube\\.com\\/watch\\?(?:[^#\\s]*&)?v=${YOUTUBE_ID_PATTERN}(?:(?:&|#)\\S*|$)`,
  'i',
);

const YOUTUBE_SHORT_LINK_REGEX = new RegExp(
  `^https:\\/\\/youtu\\.be\\/${YOUTUBE_ID_PATTERN}(?:[?#]\\S*|$)`,
  'i',
);

const YOUTUBE_SHORTS_REGEX = new RegExp(
  `^https:\\/\\/(?:www\\.|m\\.)?youtube\\.com\\/shorts\\/${YOUTUBE_ID_PATTERN}(?:[?#]\\S*|$)`,
  'i',
);

const YOUTUBE_EMBED_REGEX = new RegExp(
  `^https:\\/\\/(?:www\\.)?youtube(?:-nocookie)?\\.com\\/embed\\/${YOUTUBE_ID_PATTERN}(?:[?#]\\S*|$)`,
  'i',
);

const X_STATUS_REGEX =
  /^https:\/\/(?:(?:www\.)?x\.com|(?:www\.|mobile\.)?twitter\.com)\/([A-Za-z0-9_]{1,15})\/status\/(\d{5,25})(?:\/(?:video|photo)\/\d+)?(?:[?#]\S*|$)/i;

function buildYouTubeEmbed(videoId: string): ParsedEmbed {
  return {
    provider: 'youtube',
    id: videoId,
    embedSrc: `https://www.youtube-nocookie.com/embed/${videoId}`,
    canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
  };
}

/**
 * Parses a YouTube or X/Twitter HTTPS URL into a normalized embed descriptor,
 * or returns null when the URL is empty, insecure, or unsupported.
 */
export function parseEmbedUrl(raw: string): ParsedEmbed | null {
  const trimmed = raw.trim();
  if (!trimmed || !/^https:\/\//i.test(trimmed)) {
    return null;
  }

  const youtubeMatch =
    YOUTUBE_WATCH_REGEX.exec(trimmed) ??
    YOUTUBE_SHORT_LINK_REGEX.exec(trimmed) ??
    YOUTUBE_SHORTS_REGEX.exec(trimmed) ??
    YOUTUBE_EMBED_REGEX.exec(trimmed);

  if (youtubeMatch?.[1]) {
    return buildYouTubeEmbed(youtubeMatch[1]);
  }

  const xMatch = X_STATUS_REGEX.exec(trimmed);
  if (xMatch?.[1] && xMatch?.[2]) {
    const username = xMatch[1];
    const statusId = xMatch[2];
    return {
      provider: 'x',
      id: statusId,
      embedSrc: `https://platform.twitter.com/embed/Tweet.html?id=${statusId}`,
      canonicalUrl: `https://x.com/${username}/status/${statusId}`,
    };
  }

  return null;
}
