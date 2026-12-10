// Gemeinsame Zeitwerte der Sitzung (Server und Browser).
export const IDLE_MS = 30 * 60 * 1000; // Abmeldung nach 30 Minuten ohne Aktivität
export const ABSOLUTE_MS = 12 * 60 * 60 * 1000; // spätestens nach 12 Stunden neu anmelden
export const REFRESH_AFTER_MS = 60 * 1000; // Cookie höchstens einmal pro Minute erneuern
export const WARN_BEFORE_MS = 3 * 60 * 1000; // Warnung im Browser 3 Minuten vor der Abmeldung
export const HEARTBEAT_MS = 5 * 60 * 1000; // aktive Nutzer melden sich alle 5 Minuten beim Server
