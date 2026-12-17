/**
 * Platform admin session: an HMAC-signed, HTTP-only cookie "<expiry>.<signature>".
 * Uses Web Crypto so the same check runs in the Edge middleware and in API routes.
 * Credentials live in env vars (ADMIN_EMAIL, ADMIN_PASSWORD_HASH, ADMIN_SESSION_SECRET), never in the repo.
 */

export const ADMIN_COOKIE = "hs_admin";
export const ADMIN_SESSION_SECONDS = 12 * 60 * 60;
export const SCOUT_COOKIE = "hs_scout";
export const SCOUT_SESSION_SECONDS = 7 * 24 * 60 * 60;

export type ScoutRole = "admin" | "scout" | "viewer";

export interface ScoutSessionPayload {
  scoutId: string;
  authUserId: string;
  email: string;
  name: string;
  role: ScoutRole;
  exp: number;
}

const encoder = new TextEncoder();

function base64url(bytes: ArrayBuffer) {
  const view = new Uint8Array(bytes);
  let s = "";
  for (let i = 0; i < view.length; i++) s += String.fromCharCode(view[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sign(payload: string) {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("ADMIN_SESSION_SECRET is missing or too short");
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return base64url(await crypto.subtle.sign("HMAC", key, encoder.encode(payload)));
}

export async function createAdminToken() {
  const exp = Math.floor(Date.now() / 1000) + ADMIN_SESSION_SECONDS;
  return `${exp}.${await sign(`admin:${process.env.ADMIN_EMAIL}:${exp}`)}`;
}

export async function isValidAdminToken(token: string | undefined | null) {
  if (!token) return false;
  const [exp, sig] = token.split(".");
  if (!exp || !sig || Number(exp) < Date.now() / 1000) return false;
  try {
    const expected = await sign(`admin:${process.env.ADMIN_EMAIL}:${exp}`);
    // Constant-time comparison
    if (expected.length !== sig.length) return false;
    let diff = 0;
    for (let i = 0; i < sig.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
    return diff === 0;
  } catch {
    return false;
  }
}

export async function createScoutToken(data: Omit<ScoutSessionPayload, "exp">) {
  const exp = Math.floor(Date.now() / 1000) + SCOUT_SESSION_SECONDS;
  const payload: ScoutSessionPayload = { ...data, exp };
  const raw = btoa(unescape(encodeURIComponent(JSON.stringify(payload))))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const sig = await sign(`scout:${raw}`);
  return `${raw}.${sig}`;
}

export async function parseScoutToken(token: string | undefined | null): Promise<ScoutSessionPayload | null> {
  if (!token) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const raw = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!raw || !sig) return null;
  try {
    const expected = await sign(`scout:${raw}`);
    if (expected.length !== sig.length) return null;
    let diff = 0;
    for (let i = 0; i < sig.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
    if (diff !== 0) return null;
    const b64 = raw.replace(/-/g, "+").replace(/_/g, "/") + "==".slice(0, (4 - (raw.length % 4)) % 4);
    const json = decodeURIComponent(escape(atob(b64)));
    const parsed = JSON.parse(json) as ScoutSessionPayload;
    if (!parsed?.scoutId || !parsed?.exp || parsed.exp < Date.now() / 1000) return null;
    return parsed;
  } catch {
    return null;
  }
}

export interface ScoutInvitePayload {
  scoutId: string;
  email: string;
  name: string;
  exp: number;
}

export async function createInviteToken(data: Omit<ScoutInvitePayload, "exp">, days = 7) {
  const exp = Math.floor(Date.now() / 1000) + days * 24 * 60 * 60;
  const payload: ScoutInvitePayload = { ...data, exp };
  const raw = btoa(unescape(encodeURIComponent(JSON.stringify(payload))))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const sig = await sign(`invite:${raw}`);
  return `${raw}.${sig}`;
}

export async function parseInviteToken(token: string | undefined | null): Promise<ScoutInvitePayload | null> {
  if (!token) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const raw = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!raw || !sig) return null;
  try {
    const expected = await sign(`invite:${raw}`);
    if (expected.length !== sig.length) return null;
    let diff = 0;
    for (let i = 0; i < sig.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
    if (diff !== 0) return null;
    const b64 = raw.replace(/-/g, "+").replace(/_/g, "/") + "==".slice(0, (4 - (raw.length % 4)) % 4);
    const json = decodeURIComponent(escape(atob(b64)));
    const parsed = JSON.parse(json) as ScoutInvitePayload;
    if (!parsed?.scoutId || !parsed?.email || !parsed?.exp || parsed.exp < Date.now() / 1000) return null;
    return parsed;
  } catch {
    return null;
  }
}
