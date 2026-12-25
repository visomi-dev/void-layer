import type { APIRoute } from 'astro';

import { buildSitemap } from '../blog/xml';
import { sitePath } from '../content/site';

// Lists only the pages offered to visitors. The component catalogue stays reachable for tests and is not indexed.
export const GET: APIRoute = ({ site, url }) => {
  const pages = (['en', 'es'] as const).flatMap((locale) => [sitePath(locale, 'home'), `/${locale}/privacy/`]);

  return new Response(buildSitemap(pages.map((path) => ({ url: new URL(path, site ?? url).href }))), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
