/**
 * Caché del listado de Clubs en el navegador + versión para el CDN.
 *
 * /api/clubs se guarda en el CDN de Vercel unos minutos. Para que un cambio de tier se vea al recargar,
 * cada edición sube la "versión" (localStorage) y la URL pasa a ser otra (`?v=`), que el CDN no tiene.
 * Al cambiar lo que devuelve /api/clubs hay que subir DATA_VERSION: si no, el navegador puede servir la lista
 * anterior unos 10 minutos más.
 */
const DATA_VERSION = "2"; // 2: un grupo por liga (Segunda Federación I, II y III)
const VERSION_KEY = "herscout:clubs-version";
const DATA_KEY = "herscout:clubs-data";
let memory: { v: string; data: any } | null = null;

export function clubsVersion(): string {
  if (typeof window === "undefined") return `${DATA_VERSION}.0`;
  try {
    return `${DATA_VERSION}.${localStorage.getItem(VERSION_KEY) || "0"}`;
  } catch {
    return `${DATA_VERSION}.0`;
  }
}

/** Llamar tras guardar cualquier tier de liga o club. */
export function bumpClubsVersion() {
  memory = null;
  try {
    localStorage.setItem(VERSION_KEY, String(Date.now()));
    sessionStorage.removeItem(DATA_KEY);
  } catch {
    // storage bloqueado: solo se pierde la caché
  }
}

export function clubsUrl(): string {
  return `/api/clubs?v=${encodeURIComponent(clubsVersion())}`;
}

export function readClubsCache(): any | null {
  const v = clubsVersion();
  if (memory && memory.v === v) return memory.data;
  try {
    const raw = sessionStorage.getItem(DATA_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.v !== v) return null;
    memory = parsed;
    return parsed.data;
  } catch {
    return null;
  }
}

export function writeClubsCache(data: any) {
  memory = { v: clubsVersion(), data };
  try {
    sessionStorage.setItem(DATA_KEY, JSON.stringify(memory));
  } catch {
    // cuota llena: queda la caché en memoria
  }
}
