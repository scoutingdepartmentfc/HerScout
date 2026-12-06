import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

// Next 14 caches every fetch() made in route handlers (Data Cache, persisted in .next/cache) unless told
// otherwise: without this, the API kept serving the ratings from the first request after a new data download.
// On Node.js server, use node:https with IPv4 keep-alive to avoid undici's 10s+ per-request latency on macOS.
let serverHttpsAgent: any = null;

function serverFetchIPv4(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const https = require("node:https");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const http = require("node:http");
  if (!serverHttpsAgent) {
    serverHttpsAgent = new https.Agent({ keepAlive: true, family: 4, maxSockets: 64 });
  }

  const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  const parsed = new URL(urlStr);
  const method = (init?.method || (input instanceof Request ? input.method : "GET")).toUpperCase();

  const headers: Record<string, string> = {};
  const addHeader = (k: string, v: string) => {
    headers[k.toLowerCase()] = v;
  };
  if (input instanceof Request) {
    input.headers.forEach((v, k) => addHeader(k, v));
  }
  if (init?.headers) {
    if (init.headers instanceof Headers) {
      init.headers.forEach((v, k) => addHeader(k, v));
    } else if (Array.isArray(init.headers)) {
      for (const [k, v] of init.headers) addHeader(k, v);
    } else {
      for (const [k, v] of Object.entries(init.headers)) {
        if (v !== undefined) addHeader(k, String(v));
      }
    }
  }
  headers["accept-encoding"] = "identity";

  return new Promise<Response>(async (resolve, reject) => {
    try {
      let bodyBuf: Buffer | null = null;
      if (init?.body != null) {
        if (typeof init.body === "string") bodyBuf = Buffer.from(init.body);
        else if (Buffer.isBuffer(init.body)) bodyBuf = init.body;
        else bodyBuf = Buffer.from(await new Response(init.body).arrayBuffer());
      } else if (input instanceof Request && input.body != null) {
        bodyBuf = Buffer.from(await input.clone().arrayBuffer());
      }
      if (bodyBuf && !headers["content-length"]) {
        headers["content-length"] = String(bodyBuf.length);
      }

      const mod = parsed.protocol === "http:" ? http : https;
      const req = mod.request(
        parsed,
        {
          method,
          headers,
          agent: parsed.protocol === "http:" ? undefined : serverHttpsAgent,
          family: 4,
        },
        (res: any) => {
          const chunks: Buffer[] = [];
          res.on("data", (c: Buffer) => chunks.push(c));
          res.on("end", () => {
            const status = res.statusCode || 200;
            const raw = Buffer.concat(chunks);
            const respHeaders = new Headers();
            for (const [k, v] of Object.entries(res.headers || {})) {
              if (Array.isArray(v)) {
                for (const item of v) respHeaders.append(k, item);
              } else if (v !== undefined) {
                respHeaders.set(k, String(v));
              }
            }
            const emptyBody = status === 204 || status === 205 || status === 304 || method === "HEAD";
            resolve(new Response(emptyBody ? null : raw, { status, statusText: res.statusMessage || "", headers: respHeaders }));
          });
        }
      );

      req.on("error", reject);
      if (init?.signal) {
        if (init.signal.aborted) {
          req.destroy(new Error("Aborted"));
          return;
        }
        init.signal.addEventListener("abort", () => req.destroy(new Error("Aborted")), { once: true });
      }
      if (bodyBuf) req.write(bodyBuf);
      req.end();
    } catch (err) {
      reject(err);
    }
  });
}

const noStoreFetch: typeof fetch = (input, init) => {
  if (typeof window === "undefined") {
    return serverFetchIPv4(input, init);
  }
  return fetch(input, { ...init, cache: "no-store" });
};
const options = { global: { fetch: noStoreFetch } };

export const supabaseClient = supabaseUrl && supabaseAnonKey
  ? createClient(supabaseUrl, supabaseAnonKey, options)
  : null;

export const supabaseAdmin = supabaseUrl && supabaseServiceKey
  ? createClient(supabaseUrl, supabaseServiceKey, options)
  : supabaseClient;

