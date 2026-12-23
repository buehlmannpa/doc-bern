import { sql } from "@vercel/postgres";

// Schutz vor Passwort-Raten. Gezählt werden Fehlversuche in einem Zeitfenster, danach ist die Anmeldung kurz gesperrt.
//  - pro Benutzer UND Adresse: 5 Fehlversuche   (Normalfall: jemand vertippt sich)
//  - pro Adresse:              20 Fehlversuche  (jemand probiert viele Benutzer durch)
//  - pro Benutzer:             30 Fehlversuche  (verteilter Angriff auf ein Konto; hoch, damit Fremde niemanden leicht aussperren)
const WINDOW_S = 15 * 60;
const LOCK_S = 15 * 60;

const keysFor = (username: string, ip: string | null) => {
  const addr = ip || "unbekannt";
  return [
    { key: `ui:${username}|${addr}`, max: 5 },
    { key: `ip:${addr}`, max: 20 },
    { key: `u:${username}`, max: 30 },
  ];
};

let ready = false;
async function ensureTable() {
  if (ready) return;
  await sql`CREATE TABLE IF NOT EXISTS login_throttle (
    key TEXT PRIMARY KEY,
    fails INT NOT NULL DEFAULT 0,
    first_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    locked_until TIMESTAMPTZ
  );`;
  ready = true;
}

/** Sekunden, die die Anmeldung noch gesperrt ist (0 = nicht gesperrt). Bei Datenbankproblemen wird nicht gesperrt. */
export async function lockedSeconds(username: string, ip: string | null): Promise<number> {
  try {
    await ensureTable();
    let longest = 0;
    for (const { key } of keysFor(username, ip)) {
      const { rows } = await sql`SELECT EXTRACT(EPOCH FROM (locked_until - now()))::int AS s FROM login_throttle WHERE key = ${key} AND locked_until > now();`;
      if (rows.length) longest = Math.max(longest, rows[0].s as number);
    }
    return longest > 0 ? longest : 0;
  } catch {
    return 0;
  }
}

export async function recordFailure(username: string, ip: string | null): Promise<void> {
  try {
    await ensureTable();
    for (const { key, max } of keysFor(username, ip)) {
      await sql`
        INSERT INTO login_throttle (key, fails, first_at) VALUES (${key}, 1, now())
        ON CONFLICT (key) DO UPDATE SET
          fails = CASE WHEN login_throttle.first_at < now() - (${WINDOW_S} * interval '1 second') THEN 1 ELSE login_throttle.fails + 1 END,
          first_at = CASE WHEN login_throttle.first_at < now() - (${WINDOW_S} * interval '1 second') THEN now() ELSE login_throttle.first_at END;`;
      await sql`UPDATE login_throttle SET locked_until = now() + (${LOCK_S} * interval '1 second'), fails = 0 WHERE key = ${key} AND fails >= ${max};`;
    }
    // Alte Einträge aufräumen (Tabelle klein halten)
    await sql`DELETE FROM login_throttle WHERE first_at < now() - interval '1 day' AND (locked_until IS NULL OR locked_until < now());`;
  } catch {
    // Die Sperre ist eine Zugabe: Fehler hier dürfen die Anmeldung nicht verhindern
  }
}

export async function clearFailures(username: string, ip: string | null): Promise<void> {
  try {
    await ensureTable();
    await sql`DELETE FROM login_throttle WHERE key = ${`ui:${username}|${ip || "unbekannt"}`};`;
    // Alte Einträge (mit IP-Adresse) auch bei erfolgreicher Anmeldung aufräumen, nicht erst beim nächsten Fehlversuch
    await sql`DELETE FROM login_throttle WHERE first_at < now() - interval '1 day' AND (locked_until IS NULL OR locked_until < now());`;
  } catch {
    // ignorieren
  }
}
