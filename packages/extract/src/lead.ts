/**
 * The daily lead job's decisions, in code: which thread the homepage leads
 * with, and whether the current story is out of date. The model is asked
 * for a new story only when outOfDate() gives a reason.
 */
import type { LeadStory, WeekData } from '@bipwatch/data';

export type Hot = WeekData['hot'][number];

/**
 * The tracked BIP a thread is about, or undefined. A thread with one BIP
 * (named in its title, or the only one mentioned) is about it. Otherwise the
 * BIP mentioned in the most of its posts this week leads, when that is a
 * tracked BIP in at least 3 posts and at least twice as many as any other:
 * busy threads cite older BIPs in passing (a "BIP32" here, a "BIP341"
 * there), and those should not hide what the thread is about.
 */
export function leadBip(h: Hot, tracked: (n: number) => boolean): number | undefined {
  if (h.bips.length === 1) return tracked(h.bips[0]) ? h.bips[0] : undefined;
  const ranked = Object.entries(h.mentions ?? {})
    .map(([bip, posts]) => ({ bip: Number(bip), posts }))
    .filter((m) => h.bips.includes(m.bip))
    .sort((a, b) => b.posts - a.posts || a.bip - b.bip);
  const [first, second] = ranked;
  if (!first || !tracked(first.bip) || first.posts < 3) return undefined;
  return !second || first.posts >= 2 * second.posts ? first.bip : undefined;
}

/** The busiest thread of the 7 days that is about one tracked BIP (see leadBip). */
export function pickThread(hot: Hot[], tracked: (n: number) => boolean): Hot | undefined {
  return hot.find((h) => leadBip(h, tracked) !== undefined);
}

/** The date a bitcoin/bips pull request was merged, from the week export, or null. */
export function mergedOn(data: WeekData, url: string): string | null {
  return [...data.merged, ...(data.latest_merged ?? [])].find((m) => m.url === url)?.date ?? null;
}

/** What a story about this thread rests on now. */
export interface Now {
  status: string;
  merged: boolean;
  /** The day its pull request was merged, when the week export has it. */
  mergedOn?: string | null;
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/**
 * Why the current story should be replaced, or null to keep it. A story is
 * replaced when there is none from the last 7 days, when another thread is
 * now the busiest, when it is a week old, when its BIP changed status, or
 * when its pull request was merged after it was written. A story with no
 * basis (written by the weekly digest) is checked by the merge date: a
 * merge after the story's date replaces it. With no thread about a tracked
 * BIP, the current story stays until it ages out.
 */
export function outOfDate(current: LeadStory | null, pick: Hot | undefined, now: Now, today: string): string | null {
  if (!pick) return null;
  if (!current) return 'there is no lead story from the last 7 days';
  if (current.link.url !== pick.url) return `the busiest thread is now "${pick.title}"`;
  if (daysBetween(current.date, today) >= 7) return 'the story is a week old';
  if (current.basis && current.basis.status !== now.status) return `BIP ${current.bip} moved from ${current.basis.status} to ${now.status}`;
  if (current.basis && !current.basis.merged && now.merged) return 'its pull request was merged';
  if (!current.basis && now.mergedOn && now.mergedOn > current.date) return 'its pull request was merged';
  return null;
}
