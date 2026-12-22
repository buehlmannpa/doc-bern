import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { COOKIE_NAME, getSessionUser, parseSession, type AdminRole } from "./auth";
import { getAdminAccount } from "./db";

// Name aus dem Cookie, OHNE Prüfung in der Datenbank. Nur für Anzeige und Protokoll, nie als Zugriffsschutz.
export async function currentUsername(): Promise<string | null> {
  const store = await cookies();
  return getSessionUser(store.get(COOKIE_NAME)?.value);
}

// Angemeldeter Admin, bei jedem Aufruf gegen die Datenbank geprüft: Gelöschte Konten und geänderte Rollen wirken sofort.
export async function currentUser(): Promise<{ username: string; role: AdminRole } | null> {
  const store = await cookies();
  const session = await parseSession(store.get(COOKIE_NAME)?.value);
  if (!session) return null;
  const account = await getAdminAccount(session.username);
  if (!account) return null;
  // Konto gelöscht und unter gleichem Namen neu angelegt: Anmeldungen von vorher bleiben ungültig.
  // 5 Sekunden Reserve, weil die Uhren von Datenbank und Server leicht abweichen können.
  if (session.issuedAt < account.createdAt - 5_000) return null;
  return { username: session.username, role: account.role };
}

/**
 * Zugriffsschutz für Admin-Schnittstellen. Gehört an den Anfang JEDER Methode unter /api/admin
 * (die Middleware prüft nur das Cookie, nicht ob es das Konto noch gibt).
 * Verwendung: const denied = await denyUnlessAdmin(); if (denied) return denied;
 */
export async function denyUnlessAdmin(): Promise<NextResponse | null> {
  try {
    if (await currentUser()) return null;
    return NextResponse.json({ error: "Nicht autorisiert – bitte im Admin-Bereich anmelden." }, { status: 401 });
  } catch (e) {
    // Im Zweifel kein Zugriff
    return NextResponse.json({ error: `Anmeldung konnte nicht geprüft werden (Datenbankfehler): ${(e as Error).message}` }, { status: 503 });
  }
}

export async function requireSuperadmin(): Promise<{ username: string; role: AdminRole } | null> {
  const user = await currentUser();
  return user && user.role === "superadmin" ? user : null;
}
