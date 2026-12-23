import type { APIContext } from 'astro';
import { debateHref, loadAll, loadDebates, loadDebateStances, loadIdeas } from '@bipwatch/data';
import { bipHref } from '../lib/view.ts';

// /sitemap.xml: every HTML page, on the configured site address
// (astro.config.mjs `site`). The 404 page and the JSON API are left out.
export function GET({ site }: APIContext) {
  const paths = [
    '/', '/proposals/', '/work/', '/ideas/', '/about/',
    ...loadAll().map((b) => bipHref(b.bip.number)),
    ...loadDebates().map((d) => debateHref(d)),
    ...loadDebates().filter((d) => d.path && loadDebateStances(d.slug).length).map((d) => `${debateHref(d)}metrics/`),
    ...loadIdeas().map((i) => `/ideas/${i.slug}/`),
  ];
  const urls = paths.map((p) => `  <url><loc>${new URL(p, site)}</loc></url>`).join('\n');
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
