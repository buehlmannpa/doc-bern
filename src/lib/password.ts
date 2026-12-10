import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { hashPassword as legacyHash } from "./auth";

// Passwörter werden mit scrypt gespeichert (langsam, mit eigenem Zufallswert pro Passwort).
// Format: scrypt$N$r$p$<salt hex>$<hash hex>. Alte Hashes (einfaches SHA-256) werden beim nächsten Login automatisch ersetzt.
const N = 16384, R = 8, P = 1, KEYLEN = 64;
export const MIN_PASSWORD_LENGTH = 10;

const derive = (password: string, salt: Buffer, n: number, r: number, p: number) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, KEYLEN, { N: n, r, p, maxmem: 128 * n * r * 2 }, (e, k) => (e ? reject(e) : resolve(k)))
  );

export async function hashPasswordSecure(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, N, R, P);
  return `scrypt$${N}$${R}$${P}$${salt.toString("hex")}$${key.toString("hex")}`;
}

export type PasswordCheck = { ok: boolean; upgrade: boolean };

export async function verifyPassword(password: string, stored: string): Promise<PasswordCheck> {
  if (stored.startsWith("scrypt$")) {
    const [, n, r, p, saltHex, hashHex] = stored.split("$");
    try {
      const expected = Buffer.from(hashHex, "hex");
      const key = await derive(password, Buffer.from(saltHex, "hex"), Number(n), Number(r), Number(p));
      return { ok: key.length === expected.length && timingSafeEqual(key, expected), upgrade: false };
    } catch {
      return { ok: false, upgrade: false };
    }
  }
  // Altes Format: vergleichen und bei Erfolg zum Ersetzen markieren
  const a = Buffer.from(await legacyHash(password));
  const b = Buffer.from(stored);
  return { ok: a.length === b.length && timingSafeEqual(a, b), upgrade: true };
}

// Gleicher Rechenaufwand auch bei unbekanntem Benutzer (kein Rückschluss, ob es den Benutzer gibt)
export async function dummyVerify(password: string): Promise<void> {
  await derive(password, Buffer.alloc(16), N, R, P).catch(() => {});
}

export function passwordProblem(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `Das Passwort muss mindestens ${MIN_PASSWORD_LENGTH} Zeichen lang sein.`;
  if (password.length > 200) return "Das Passwort ist zu lang (höchstens 200 Zeichen).";
  return null;
}
