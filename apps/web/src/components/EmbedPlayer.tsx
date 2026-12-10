import { parseEmbedUrl } from '@news/shared';

export interface EmbedPlayerProps {
  url: string;
  className?: string;
}

export function EmbedPlayer({ url, className = 'my-8' }: EmbedPlayerProps) {
  const parsed = parseEmbedUrl(url);
  if (!parsed) {
    return null;
  }

  if (parsed.provider === 'youtube') {
    return (
      <figure className={className}>
        <div className="aspect-[16/9] w-full overflow-hidden rounded-xl bg-stone-950">
          <iframe
            src={parsed.embedSrc}
            title="Embedded YouTube video"
            loading="lazy"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="h-full w-full border-0"
          />
        </div>
      </figure>
    );
  }

  return (
    <figure className={className}>
      <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
        <iframe
          src={parsed.embedSrc}
          title="Embedded X post"
          loading="lazy"
          className="min-h-[340px] w-full border-0"
        />
      </div>
      <figcaption className="mt-2 text-xs text-stone-500">
        <a
          href={parsed.canonicalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-stone-700"
        >
          View post on X
        </a>
      </figcaption>
    </figure>
  );
}
