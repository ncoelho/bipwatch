// Public sentiment on a debate page: readers' avatars. The build copies each
// reader's X picture to site/public/avatars/x/<handle>.jpg (npm run
// reader-avatars), so visitors' browsers never load anything from X; a
// reader without one gets their initials on a colour picked from the handle.
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(process.cwd(), 'public', 'avatars', 'x');

/** The copied picture's path on the site, or null. */
export const avatarSrc = (handle: string): string | null => {
  const f = `${handle.toLowerCase()}.jpg`;
  return existsSync(join(dir, f)) ? `/avatars/x/${f}` : null;
};

/** Up to two letters from the display name, else the handle. */
export function initials(name: string, handle: string): string {
  const words = name.normalize('NFKC').replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  const pick = words.length >= 2 ? words[0][0] + words[1][0] : (words[0] ?? handle).slice(0, 2);
  return pick.toUpperCase();
}

/** A gradient that is the same for a handle on every build. */
export function avatarTint(handle: string): string {
  let h = 0;
  for (const c of handle.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const a = h % 360;
  return `linear-gradient(135deg, hsl(${a} 70% 72%), hsl(${(a + 50) % 360} 70% 62%))`;
}
