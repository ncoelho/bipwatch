/**
 * npm run reader-avatars: copies each public sentiment reader's X picture
 * to site/public/avatars/x/<lower-case handle>.jpg (200 px), so visitors'
 * browsers never load anything from X. Pictures already copied are kept;
 * one that fails leaves that reader with initials. Never fails the build.
 * Run by site:snapshot before every build.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { findDataDir, loadDebateReaders, loadDebates } from './index.ts';

/** The 200 px version of an X profile picture URL. */
export const biggerAvatar = (url: string) => url.replace(/_(normal|bigger|mini|x96)(\.\w+)$/, '_200x200$2');

if (import.meta.url === `file://${process.argv[1]}`) {
  const dataDir = findDataDir();
  const out = resolve(dataDir, '..', 'site', 'public', 'avatars', 'x');
  let copied = 0, kept = 0, failed = 0;
  for (const d of loadDebates(dataDir).filter((x) => x.public_sentiment)) {
    for (const r of loadDebateReaders(d.slug, dataDir)) {
      if (!r.avatar) continue;
      const file = join(out, `${r.handle.toLowerCase()}.jpg`);
      if (existsSync(file)) { kept++; continue; }
      try {
        const res = await fetch(biggerAvatar(r.avatar), { signal: AbortSignal.timeout(10_000) });
        const type = res.headers.get('content-type') ?? '';
        if (!res.ok || !type.startsWith('image/')) throw new Error(`${res.status} ${type}`);
        const body = new Uint8Array(await res.arrayBuffer());
        if (body.length > 300_000) throw new Error('too big');
        mkdirSync(out, { recursive: true });
        writeFileSync(file, body);
        copied++;
      } catch (e) {
        failed++;
        console.warn(`reader-avatars: ${r.handle}: ${(e as Error).message}`);
      }
    }
  }
  if (copied + kept + failed) console.log(`reader-avatars: ${copied} copied, ${kept} already there, ${failed} failed`);
}
