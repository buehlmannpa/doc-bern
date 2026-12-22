import { NextResponse } from "next/server";
import { verifyLogin } from "@/lib/db";
import { logAudit, clientIp } from "@/lib/audit";
import { lockedSeconds, recordFailure, clearFailures } from "@/lib/login-throttle";
import { COOKIE_NAME, ABSOLUTE_MS, makeSessionToken, normalizeUsername } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let username = "";
  let password = "";
  try {
    const body = await request.json();
    username = normalizeUsername(String(body.username || ""));
    password = String(body.password || "");
  } catch {
    return NextResponse.json({ error: "Ungültige Anfrage" }, { status: 400 });
  }

  if (!username || !password) {
    return NextResponse.json({ error: "Benutzername und Passwort erforderlich" }, { status: 400 });
  }

  // Zu viele Fehlversuche: Anmeldung kurz gesperrt (auch das richtige Passwort wird dann nicht geprüft)
  const ip = clientIp(request);
  const wait = await lockedSeconds(username, ip);
  if (wait > 0) {
    await logAudit(request, { action: "login_failed", entity: "login", label: username, actor: null, detail: "gesperrt (zu viele Fehlversuche)" });
    return NextResponse.json(
      { error: `Zu viele Fehlversuche. Bitte in ${Math.ceil(wait / 60)} Minute(n) erneut versuchen.` },
      { status: 429, headers: { "Retry-After": String(wait) } }
    );
  }

  let user = null;
  try {
    user = await verifyLogin(username, password);
  } catch (e) {
    return NextResponse.json({ error: `Fehler: ${(e as Error).message}` }, { status: 500 });
  }

  if (!user) {
    await recordFailure(username, ip);
    await logAudit(request, { action: "login_failed", entity: "login", label: username, actor: null });
    return NextResponse.json({ error: "Benutzername oder Passwort falsch" }, { status: 401 });
  }
  await clearFailures(username, ip);
  await logAudit(request, { action: "login", entity: "login", actor: user.username });

  const token = await makeSessionToken(user.username);
  const res = NextResponse.json({ ok: true, user: { username: user.username, name: user.name, role: user.role } });
  res.cookies.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: Math.floor(ABSOLUTE_MS / 1000),
  });
  return res;
}
