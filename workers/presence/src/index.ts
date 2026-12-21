/**
 * Who is reading a page right now. One Durable Object per room (a debate's
 * slug); each open page holds a WebSocket to it, and every time someone
 * arrives or leaves the object sends everyone the new count.
 *
 * People, not tabs: each socket is tagged with a hash of the visitor's IP,
 * and the count is the number of distinct tags. The tags live only in the
 * open connections; nothing is written to storage. A visitor can hold at
 * most MAX_PER_VISITOR sockets in a room.
 *
 * Uses the WebSocket Hibernation API (ctx.acceptWebSocket), so an object
 * with idle sockets sleeps and is not billed for the time. The site's Pages
 * Function functions/api/presence.ts forwards the browser's upgrade request
 * here through a Durable Object binding named PRESENCE.
 */

// The few Workers runtime types this file uses (no @cloudflare/workers-types here).
interface CfWebSocket {
  send(message: string): void;
  close(code?: number, reason?: string): void;
  readyState: number;
}
interface DurableObjectState {
  acceptWebSocket(ws: CfWebSocket, tags?: string[]): void;
  getWebSockets(tag?: string): CfWebSocket[];
  getTags(ws: CfWebSocket): string[];
}
declare const WebSocketPair: { new (): { 0: CfWebSocket; 1: CfWebSocket } };

const MAX_PER_VISITOR = 8;
const OPEN = 1;

/** Distinct visitors among the open sockets, leaving out one that is closing. */
export function countVisitors(sockets: CfWebSocket[], tagsOf: (ws: CfWebSocket) => string[], leaving?: CfWebSocket): number {
  const seen = new Set<string>();
  for (const ws of sockets) if (ws !== leaving && ws.readyState === OPEN) seen.add(tagsOf(ws)[0] ?? '');
  return seen.size;
}

async function visitorTag(req: Request): Promise<string> {
  const ip = req.headers.get('cf-connecting-ip') ?? '';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`presence:${ip}`));
  return [...new Uint8Array(digest).slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export class Presence {
  constructor(private ctx: DurableObjectState) {}

  async fetch(req: Request): Promise<Response> {
    if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      return Response.json({ n: this.count() }, { headers: { 'cache-control': 'no-store' } });
    }
    const tag = await visitorTag(req);
    if (this.ctx.getWebSockets(tag).length >= MAX_PER_VISITOR) return new Response('Too many connections', { status: 429 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], [tag]);
    this.broadcast();
    return new Response(null, { status: 101, webSocket: pair[0] } as ResponseInit);
  }

  // Pages send nothing; anything they do send is ignored.
  webSocketMessage() {}

  webSocketClose(ws: CfWebSocket, code: number) {
    try { ws.close(code === 1005 ? 1000 : code, 'bye'); } catch { /* already closed */ }
    this.broadcast(ws);
  }

  webSocketError(ws: CfWebSocket) {
    this.broadcast(ws);
  }

  private count(leaving?: CfWebSocket) {
    return countVisitors(this.ctx.getWebSockets(), (ws) => this.ctx.getTags(ws), leaving);
  }

  private broadcast(leaving?: CfWebSocket) {
    const msg = JSON.stringify({ n: this.count(leaving) });
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === leaving || ws.readyState !== OPEN) continue;
      try { ws.send(msg); } catch { /* gone */ }
    }
  }
}

// The Worker exists to host the class; the site reaches it through the binding.
export default {
  fetch: () => new Response('Not found', { status: 404 }),
};
