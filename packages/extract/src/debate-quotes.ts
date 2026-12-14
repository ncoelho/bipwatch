/**
 * Checks every quote in data/debates, and every idea's problem quote and
 * evidence quote in data/ideas, against the archive: the post at the
 * quote's url must contain it, after the same normalization the recheck uses
 * plus Markdown links reduced to their text and emphasis marks dropped
 * (Delving posts are Markdown; a quote is copied from the rendered text).
 *
 *   npm run debate-quotes            every debate
 *   npm run debate-quotes -- ecc-break
 */
import { loadDebates, loadIdeaEvidence, loadIdeas, type Debate, type DebateQuote } from '@bipwatch/data';
import { connect } from '@bipwatch/collect';
import { normalize } from './recheck.ts';

/** Body text as a reader sees it: [text](url) becomes text, * and ` go. */
export const plain = (s: string) => normalize(s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*`]/g, ''));

/** Every quote in a debate, with where it sits, for error messages. */
export function quotesOf(d: Debate): { where: string; quote: DebateQuote }[] {
  return [
    ...d.approaches.flatMap((a) => a.quotes.map((quote, i) => ({ where: `${a.id} quote ${i + 1}`, quote }))),
    ...d.approaches.flatMap((a) => Object.entries(a.path ?? {}).flatMap(([k, st]) => (st.quote ? [{ where: `${a.id} path ${k}`, quote: st.quote }] : []))),
    ...d.settled.flatMap((p, i) => (p.quote ? [{ where: `settled ${i + 1}`, quote: p.quote }] : [])),
    ...d.open.flatMap((p, i) => (p.quote ? [{ where: `open ${i + 1}`, quote: p.quote }] : [])),
  ];
}

/** Problems with one quote, given the post at its url (or null when the archive lacks it). */
export function checkQuote(q: DebateQuote, post: { author: string | null; body_text: string } | null): string[] {
  if (!post) return [`no archived post at ${q.url}`];
  const errors: string[] = [];
  if (!plain(post.body_text).includes(plain(q.text))) errors.push(`not found verbatim in ${q.url}`);
  if (post.author && post.author !== q.by) errors.push(`by ${q.by}, but the post is by ${post.author}`);
  return errors;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const only = process.argv[2];
  const db = connect();
  let checked = 0;
  const problems: string[] = [];
  for (const d of loadDebates().filter((d) => !only || d.slug === only)) {
    for (const { where, quote } of quotesOf(d)) {
      const { rows } = await db.query<{ author: string | null; body_text: string }>('SELECT author, body_text FROM documents WHERE url = $1 LIMIT 1', [quote.url]);
      checked++;
      for (const e of checkQuote(quote, rows[0] ?? null)) problems.push(`${d.slug} ${where}: ${e}`);
    }
  }
  for (const i of only ? [] : loadIdeas()) {
    const quote = i.problem.quote;
    const { rows } = await db.query<{ author: string | null; body_text: string }>('SELECT author, body_text FROM documents WHERE url = $1 LIMIT 1', [quote.url]);
    checked++;
    for (const e of checkQuote(quote, rows[0] ?? null)) problems.push(`idea ${i.slug} problem: ${e}`);
  }
  for (const e of only ? [] : loadIdeaEvidence()) {
    const quote = { text: e.source.quote, by: e.by, url: e.source.url };
    const { rows } = await db.query<{ author: string | null; body_text: string }>('SELECT author, body_text FROM documents WHERE url = $1 LIMIT 1', [quote.url]);
    checked++;
    for (const x of checkQuote(quote, rows[0] ?? null)) problems.push(`idea ${e.idea} evidence ${e.id}: ${x}`);
  }
  await db.end();
  for (const p of problems) console.log(`ERROR  ${p}`);
  console.log(`debate-quotes: ${checked} quotes checked, ${problems.length} problems.`);
  process.exit(problems.length ? 1 : 0);
}
