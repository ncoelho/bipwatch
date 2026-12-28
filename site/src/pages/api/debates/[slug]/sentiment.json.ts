import { loadDebateReaders, loadDebates } from '@bipwatch/data';
import { API_VERSION } from '../../../../lib/view.ts';

// Public sentiment on a debate, as data: what the share form's endpoint
// (functions/api/sentiment.ts) checks a new entry against, and every reader
// on file. Static file at /api/debates/<slug>/sentiment.json, for debates
// that take public sentiment.
export function getStaticPaths() {
  return loadDebates()
    .filter((d) => d.public_sentiment)
    .map((d) => ({ params: { slug: d.slug } }));
}

export function GET({ params }: { params: { slug: string } }) {
  const d = loadDebates().find((x) => x.slug === params.slug)!;
  const readers = loadDebateReaders(d.slug);
  const body = {
    api_version: API_VERSION,
    slug: d.slug,
    path: d.path,
    title: d.title,
    started: d.started,
    public_sentiment: d.public_sentiment,
    approaches: d.approaches.map((a) => ({ id: a.id, name: a.name })),
    // Lower-case handles, so the endpoint can say "this replaces your earlier one".
    readers: readers.map((r) => r.handle.toLowerCase()),
    // The endpoint also reads each post's link here: only a newer post replaces an entry.
    entries: readers.map((r) => ({ handle: r.handle, name: r.name, approach: r.approach, post: r.post })),
  };
  return new Response(JSON.stringify(body, null, 2), { headers: { 'Content-Type': 'application/json' } });
}
