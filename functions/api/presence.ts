/**
 * GET /api/presence: how many people have the site open (site/src/lib/
 * presence.ts, shown by OnlineNow.astro). Every page's WebSocket upgrade is
 * handed to one Durable Object in the Worker workers/presence, which sends
 * everyone the count whenever it changes; a plain GET answers it once as JSON.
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
interface Env { PRESENCE?: DurableObjectNamespace }
interface Ctx { request: Request; env: Env }

export const onRequestGet = async ({ request, env }: Ctx): Promise<Response> => {
  if (!env.PRESENCE) return new Response('Not found', { status: 404 });
  // One room for the whole site.
  return env.PRESENCE.get(env.PRESENCE.idFromName('site')).fetch(request);
};
