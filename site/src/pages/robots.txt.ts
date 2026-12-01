import type { APIContext } from 'astro';

// /robots.txt: everything may be crawled; points at the sitemap on the
// configured site address (astro.config.mjs `site`).
export function GET({ site }: APIContext) {
  const body = `User-agent: *\nAllow: /\n\nSitemap: ${new URL('/sitemap.xml', site)}\n`;
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
