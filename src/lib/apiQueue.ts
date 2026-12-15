/**
 * Keeps page navigation responsive when the API is slow. Over HTTP/1.1 (`next dev`, `next start`) the browser opens
 * at most 6 connections per site: a page with many slow /api requests took them all, and a click on the menu waited
 * until they finished. Here at most 4 /api reads run at once, so there is always room for the navigation.
 * Over HTTP/2 or HTTP/3 (production) there is no such limit and nothing changes.
 */
const MAX_READS = 4;

type Waiting = { path: string; start: () => void };

function install() {
  const w = window as typeof window & { __apiQueue?: boolean };
  if (w.__apiQueue) return;
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (!nav?.nextHopProtocol?.startsWith("http/1")) return;
  w.__apiQueue = true;

  const original = window.fetch.bind(window);
  const waiting: Waiting[] = [];
  let running = 0;

  const next = () => {
    while (running < MAX_READS && waiting.length) {
      // The page on screen goes before requests left over from the previous one
      const i = waiting.findIndex((x) => x.path === window.location.pathname);
      running++;
      waiting.splice(Math.max(i, 0), 1)[0].start();
    }
  };

  window.fetch = (input, init) => {
    const method = (init?.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (method !== "GET" || url.origin !== window.location.origin || !url.pathname.startsWith("/api/")) {
      return original(input, init);
    }
    return new Promise<Response>((resolve, reject) => {
      waiting.push({
        path: window.location.pathname,
        start: () =>
          original(input, init)
            .then(resolve, reject)
            .finally(() => {
              running--;
              next();
            }),
      });
      next();
    });
  };
}

if (typeof window !== "undefined") install();

export {};
