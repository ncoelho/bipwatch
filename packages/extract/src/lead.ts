/**
 * The daily lead job's decisions, in code: which thread the homepage leads
 * with, and whether the current story is out of date. The model is asked
 * for a new story only when outOfDate() gives a reason.
 */
import type { LeadStory, WeekData } from '@bipwatch/data';

export type Hot = WeekData['hot'][number];

/** The busiest thread of the 7 days whose BIPs are exactly one tracked BIP. */
export function pickThread(hot: Hot[], tracked: (n: number) => boolean): Hot | undefined {
  return hot.find((h) => h.bips.length === 1 && tracked(h.bips[0]));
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
