import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

// Next 14 caches every fetch() made in route handlers (Data Cache, persisted in .next/cache) unless told
// otherwise: without this, the API kept serving the ratings from the first request after a new data download.
//
// En macOS el fetch de Node (undici) tardaba 10 s+ por petición intentando IPv6 primero: basta con preferir
// IPv4 en la resolución DNS. Antes se usaba un cliente node:https propio con "accept-encoding: identity",
// que desactivaba gzip: Supabase devolvía el JSON sin comprimir (5-10x más egress) y agotó la cuota.
if (typeof window === "undefined" && process.env.NEXT_RUNTIME === "nodejs") {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("node:dns").setDefaultResultOrder("ipv4first");
  } catch {
    // Entorno sin node:dns: se queda el orden por defecto
  }
}

const noStoreFetch: typeof fetch = (input, init) => fetch(input, { ...init, cache: "no-store" });
const options = { global: { fetch: noStoreFetch } };

export const supabaseClient = supabaseUrl && supabaseAnonKey
  ? createClient(supabaseUrl, supabaseAnonKey, options)
  : null;

export const supabaseAdmin = supabaseUrl && supabaseServiceKey
  ? createClient(supabaseUrl, supabaseServiceKey, options)
  : supabaseClient;

