// Benutzerbezogene Authentifizierung (Benutzername + Passwort).
// Session-Cookie = "<username>|<signatur>", edge-kompatibel via Web Crypto.

export const COOKIE_NAME = "doc_admin_session";

export type AdminRole = "superadmin" | "admin";

let warned = false;
function secret(): string {
  if (!process.env.SESSION_SECRET && process.env.NODE_ENV === "production" && !warned) {
    warned = true;
    console.error("SICHERHEIT: SESSION_SECRET fehlt. Es wird ein bekannter Ersatzwert verwendet, Sitzungen können gefälscht werden. Bitte in Vercel setzen.");
  }
  return process.env.SESSION_SECRET || "doc-bern-club-secret";
}

async function sha256hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// Passwort-Hash (für Speicherung/Vergleich)
export function hashPassword(password: string): Promise<string> {
  return sha256hex(`${password}::${secret()}::pw`);
}

// ---- Sitzung ----
// Cookie = "<benutzer>|<ausgestellt>|<zuletzt aktiv>|<HMAC-Signatur>" (Zeiten in ms).
// Die Gültigkeit wird auf dem Server geprüft (nicht nur im Browser):
//  - Inaktivität: nach IDLE_MS ohne Aktivität ungültig (gleitend, wird bei Aktivität verlängert)
//  - Absolute Dauer: nach ABSOLUTE_MS ungültig, auch bei ständiger Aktivität
// Richtwerte nach OWASP Session Management Cheat Sheet (Inaktivität 15–30 Min., zusätzlich absolute Dauer).
export { IDLE_MS, ABSOLUTE_MS, REFRESH_AFTER_MS } from "./session-config";
import { IDLE_MS, ABSOLUTE_MS, REFRESH_AFTER_MS } from "./session-config";

async function hmacHex(message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function makeSessionToken(username: string, issuedAt: number = Date.now(), lastActive: number = issuedAt): Promise<string> {
  const body = `${username}|${issuedAt}|${lastActive}`;
  return `${body}|${await hmacHex(body)}`;
}

export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return result === 0;
}

export type ParsedSession = { username: string; issuedAt: number; lastActive: number };

// Prüft Signatur, Inaktivität und absolute Dauer. null = ungültig oder abgelaufen.
export async function parseSession(token: string | undefined, now: number = Date.now()): Promise<ParsedSession | null> {
  if (!token) return null;
  const parts = token.split("|");
  if (parts.length !== 4) return null; // inkl. altes Format ohne Zeiten: ungültig
  const [username, iat, last, sig] = parts;
  if (!username || !/^\d{10,15}$/.test(iat) || !/^\d{10,15}$/.test(last)) return null;
  if (!safeEqual(sig, await hmacHex(`${username}|${iat}|${last}`))) return null;
  const issuedAt = Number(iat);
  const lastActive = Number(last);
  if (now - lastActive > IDLE_MS) return null; // zu lange inaktiv
  if (now - issuedAt > ABSOLUTE_MS) return null; // absolute Höchstdauer
  if (issuedAt > now + 60_000 || lastActive > now + 60_000) return null; // Zeitstempel aus der Zukunft
  return { username, issuedAt, lastActive };
}

// Neues Cookie mit aktualisierter "zuletzt aktiv"-Zeit, falls die letzte Verlängerung länger her ist. Sonst null.
export async function refreshedSessionToken(token: string | undefined, now: number = Date.now()): Promise<string | null> {
  const s = await parseSession(token, now);
  if (!s || now - s.lastActive < REFRESH_AFTER_MS) return null;
  return makeSessionToken(s.username, s.issuedAt, now);
}

// Liefert den eingeloggten Benutzernamen, oder null wenn ungültig oder abgelaufen.
export async function getSessionUser(token: string | undefined): Promise<string | null> {
  return (await parseSession(token))?.username ?? null;
}

export async function isValidSession(token: string | undefined): Promise<boolean> {
  return (await getSessionUser(token)) !== null;
}

export function normalizeUsername(u: string): string {
  return (u || "").trim().toLowerCase().replace(/[^a-z0-9_.-]/g, "");
}
