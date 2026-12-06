/**
 * Cabeceras para que el CDN de Vercel guarde una respuesta de la API y la sirva a todas las peticiones
 * durante `seconds` (y, ya caducada, mientras la regenera en segundo plano durante `staleSeconds`).
 *
 * La caché en memoria de cada ruta solo vale para una instancia de la función: con cada arranque en frío
 * se volvía a descargar media base de datos de Supabase (egress). Con esto la carga se hace una vez por
 * intervalo para todos. `Vercel-CDN-Cache-Control` solo lo lee el CDN de Vercel (no navegadores ni otros
 * proxies) y el middleware de login se ejecuta antes de la caché, así que nadie sin sesión la ve.
 */
export function cdnCacheHeaders(seconds = 300, staleSeconds = 3600): Record<string, string> {
  return {
    "Vercel-CDN-Cache-Control": `max-age=${seconds}, stale-while-revalidate=${staleSeconds}`,
    // En el navegador, como antes: 1 min fresca y luego se revalida
    "Cache-Control": "private, max-age=60, stale-while-revalidate=600",
  };
}
