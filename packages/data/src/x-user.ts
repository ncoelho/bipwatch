/**
 * A reader's X profile picture, from the paid X API (pay-per-use, about
 * $0.01 a lookup). X's free embed endpoint stopped giving pictures in
 * December 2026, so this is only asked for a reader who has none on file:
 * once per reader. The token is X_BEARER_TOKEN (a GitHub secret for the
 * daily recheck, a Cloudflare secret for the share form).
 */

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export type XAvatarResult = { ok: true; avatar: string | null } | { ok: false; error: string };

/** The picture's pbs.twimg.com URL; avatar null when X has the account but no picture. */
export async function fetchXAvatar(handle: string, token: string, f: Fetch = fetch): Promise<XAvatarResult> {
  if (!/^[A-Za-z0-9_]{1,15}$/.test(handle)) return { ok: false, error: 'bad handle' };
  let res: Response;
  try {
    res = await f(`https://api.x.com/2/users/by/username/${handle}?user.fields=profile_image_url`, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  if (!res.ok) return { ok: false, error: `X API ${res.status}` };
  let j: { data?: { profile_image_url?: string }; errors?: { title?: string; detail?: string }[] };
  try {
    j = (await res.json()) as typeof j;
  } catch {
    return { ok: false, error: 'X API sent no JSON' };
  }
  if (!j.data) return { ok: false, error: j.errors?.[0]?.detail ?? j.errors?.[0]?.title ?? 'no user' };
  const url = j.data.profile_image_url;
  return { ok: true, avatar: url?.startsWith('https://pbs.twimg.com/') ? url : null };
}
