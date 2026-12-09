import { useEffect } from 'react';

export interface DocumentMetaOptions {
  title: string;
  description?: string;
  canonicalPath?: string;
  ogType?: 'website' | 'article';
  ogImage?: string;
}

function upsertMetaTag(attr: 'name' | 'property', key: string, content: string) {
  let element = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attr, key);
    document.head.appendChild(element);
  }
  element.setAttribute('content', content);
}

function upsertCanonicalLink(href: string) {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

export function useDocumentMeta({
  title,
  description = 'Independent reporting across world news, technology, economy, and culture.',
  canonicalPath,
  ogType = 'website',
  ogImage,
}: DocumentMetaOptions) {
  useEffect(() => {
    document.title = title;
    upsertMetaTag('name', 'description', description);
    upsertMetaTag('property', 'og:title', title);
    upsertMetaTag('property', 'og:description', description);
    upsertMetaTag('property', 'og:type', ogType);
    upsertMetaTag('name', 'twitter:card', ogImage ? 'summary_large_image' : 'summary');
    upsertMetaTag('name', 'twitter:title', title);
    upsertMetaTag('name', 'twitter:description', description);

    if (ogImage) {
      upsertMetaTag('property', 'og:image', ogImage);
      upsertMetaTag('name', 'twitter:image', ogImage);
    }

    const siteUrl =
      (import.meta.env.VITE_SITE_URL as string | undefined)?.trim().replace(/\/$/, '') ||
      window.location.origin;
    if (canonicalPath !== undefined) {
      const canonicalUrl = `${siteUrl}${canonicalPath.startsWith('/') ? canonicalPath : `/${canonicalPath}`}`;
      upsertCanonicalLink(canonicalUrl);
      upsertMetaTag('property', 'og:url', canonicalUrl);
    }
  }, [title, description, canonicalPath, ogType, ogImage]);
}
