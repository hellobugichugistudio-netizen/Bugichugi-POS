import { useEffect } from 'react';

interface SeoHeadProps {
  title: string;
  description: string;
  path?: string;
  robots?: string;
  imagePath?: string;
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>>;
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export function SeoHead({
  title,
  description,
  path,
  robots = 'index, follow',
  imagePath = '/assets/aistudio/Logo_bef9e963.png',
  jsonLd,
}: SeoHeadProps) {
  useEffect(() => {
    document.title = title;
    upsertMeta('name', 'description', description);
    upsertMeta('name', 'robots', robots);
    upsertMeta('property', 'og:site_name', 'BUGICHUGI POS');
    upsertMeta('property', 'og:title', title);
    upsertMeta('property', 'og:description', description);
    upsertMeta('name', 'twitter:title', title);
    upsertMeta('name', 'twitter:description', description);

    if (typeof window !== 'undefined') {
      const canonicalHref = `${window.location.origin}${path ?? window.location.pathname}`;
      const resolvedImage = imagePath.startsWith('http')
        ? imagePath
        : `${window.location.origin}${imagePath}`;
      upsertMeta('property', 'og:url', canonicalHref);
      upsertMeta('property', 'og:image', resolvedImage);
      upsertMeta('property', 'og:image:alt', 'BUGICHUGI POS by BUGICHUGI DIGITAL');
      upsertMeta('name', 'twitter:image', resolvedImage);

      let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
      if (!canonical) {
        canonical = document.createElement('link');
        canonical.setAttribute('rel', 'canonical');
        document.head.appendChild(canonical);
      }
      canonical.setAttribute('href', canonicalHref);
    }

    const scriptId = 'bugichugi-seo-jsonld';
    const existingScript = document.getElementById(scriptId);
    if (jsonLd) {
      const scriptEl = existingScript || document.createElement('script');
      scriptEl.id = scriptId;
      scriptEl.setAttribute('type', 'application/ld+json');
      scriptEl.textContent = JSON.stringify(jsonLd);
      if (!existingScript) {
        document.head.appendChild(scriptEl);
      }
    } else if (existingScript) {
      existingScript.remove();
    }
  }, [title, description, path, robots, imagePath, jsonLd]);

  return null;
}
