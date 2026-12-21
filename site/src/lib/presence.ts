/**
 * How many people have the site open right now. Every page (Base.astro)
 * holds one WebSocket to /api/presence, so everyone browsing is counted;
 * the number shows only where a page places <OnlineNow /> (an element with
 * data-online), from MIN people up so a reader never sees just themselves.
 *
 * A tab hidden for HIDDEN_GRACE disconnects and comes back when shown, so
 * background tabs don't count. Without the service (no binding, or local
 * builds) the socket never opens and, after three tries, it stops.
 */
const MIN = 2;
const HIDDEN_GRACE = 30_000;

export function initPresence() {
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/presence`;
  let ws: WebSocket | null = null;
  let wait = 2000;
  let opened = false;
  let failures = 0;
  let retry: number | undefined;
  let away: number | undefined;

  const show = (count: number | null) => {
    for (const el of document.querySelectorAll<HTMLElement>('[data-online]')) {
      const n = el.querySelector<HTMLElement>('[data-n]');
      if (n && count !== null) n.textContent = String(count);
      el.hidden = count === null || count < MIN;
    }
  };
  const connect = () => {
    if (ws || document.hidden) return;
    ws = new WebSocket(url);
    ws.onopen = () => { opened = true; failures = 0; wait = 2000; };
    ws.onmessage = (e) => {
      try { show(Number(JSON.parse(e.data).n) || 0); } catch { /* ignore */ }
    };
    ws.onclose = () => {
      ws = null;
      show(null);
      // No service here (never opened, three times): stop trying.
      if (!opened && ++failures >= 3) return;
      if (!document.hidden) retry = window.setTimeout(connect, wait);
      wait = Math.min(wait * 2, 60_000);
    };
  };
  const disconnect = () => {
    clearTimeout(retry);
    ws?.close(1000);
  };
  document.addEventListener('visibilitychange', () => {
    clearTimeout(away);
    if (document.hidden) away = window.setTimeout(disconnect, HIDDEN_GRACE);
    else connect();
  });
  addEventListener('pagehide', disconnect);
  addEventListener('pageshow', (e) => { if (e.persisted) connect(); });
  connect();
}
