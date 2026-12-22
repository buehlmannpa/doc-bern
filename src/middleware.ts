import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { COOKIE_NAME, ABSOLUTE_MS, isValidSession, refreshedSessionToken } from "./lib/auth";

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Pfad als Header weitergeben, damit das Layout den Wartungsmodus korrekt
  // (nur für Nicht-Admin-Seiten) anzeigen kann.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-pathname", pathname);

  // Admin-Bereich absichern. Login und Upload sind ausgenommen:
  // Login ist öffentlich, der Upload-Endpoint prüft die Anmeldung selbst und
  // muss zusätzlich den Abschluss-Callback von Vercel Blob (ohne Cookie) empfangen.
  const needsAuth =
    (pathname.startsWith("/admin") && pathname !== "/admin/login") ||
    (pathname.startsWith("/api/admin") && pathname !== "/api/admin/upload");

  if (needsAuth) {
    const cookie = request.cookies.get(COOKIE_NAME)?.value;
    const valid = await isValidSession(cookie);
    if (!valid) {
      if (pathname.startsWith("/api/")) {
        return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
      }
      const url = request.nextUrl.clone();
      url.pathname = "/admin/login";
      const res = NextResponse.redirect(url);
      if (cookie) res.cookies.set(COOKIE_NAME, "", { path: "/", maxAge: 0 }); // abgelaufenes Cookie entfernen
      return res;
    }
    // Aktivität verlängert die Sitzung (gleitende Inaktivitäts-Frist), die absolute Höchstdauer bleibt
    const refreshed = await refreshedSessionToken(cookie);
    if (refreshed) {
      const res = NextResponse.next({ request: { headers: requestHeaders } });
      res.cookies.set(COOKIE_NAME, refreshed, {
        httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: Math.floor(ABSOLUTE_MS / 1000),
      });
      return res;
    }
  }

  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  // Läuft auf allen Seiten/Routen ausser statischen Assets.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|logo.png|logo.svg|apple-touch-icon.png|icon-512.png|manifest.json|images/).*)",
  ],
};
