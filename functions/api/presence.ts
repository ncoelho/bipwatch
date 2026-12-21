/**
 * GET /api/presence?room=<debate slug>: the "reading now" counter on debate
 * pages (site/src/components/ReadingNow.astro). A WebSocket upgrade is handed
 * to the room's Durable Object in the Worker workers/presence, which sends
 * the count of people on the page whenever it changes; a plain GET answers
 * the count once as JSON.
 *
 * Settings (Cloudflare Pages → Settings → Bindings):
 *   PRESENCE  Durable Object binding: Worker "bipwatch-presence", class "Presence"
 * Without it the endpoint answers 404 and pages show no counter.
 */
interface DurableObjectStub { fetch(req: Request): Promise<Response> }
interface DurableObjectNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): DurableObjectStub;
}
interface Env {
  ASSETS: { fetch: (req: Request | string) => Promise<Response> };
  PRESENCE?: DurableObjectNamespace;
}
interface Ctx { request: Request; env: Env }

/** Debate slugs: lower-case words and hyphens. */
const ROOM = /^[a-z0-9][a-z0-9-]{0,63}$/;

export const onRequestGet = async ({ request, env }: Ctx): Promise<Response> => {
  if (!env.PRESENCE) return new Response('Not found', { status: 404 });
  const room = new URL(request.url).searchParams.get('room') ?? '';
  if (!ROOM.test(room)) return new Response('Bad room', { status: 400 });
  // Only debates have rooms: each has a social image in the build.
  const og = await env.ASSETS.fetch(new URL(`/og/${room}.png`, request.url).toString());
  if (!og.ok) return new Response('No such debate', { status: 404 });
  return env.PRESENCE.get(env.PRESENCE.idFromName(room)).fetch(request);
};
