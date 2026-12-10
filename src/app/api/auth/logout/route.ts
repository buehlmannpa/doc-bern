import { NextResponse } from "next/server";
import { COOKIE_NAME } from "@/lib/auth";
import { currentUsername } from "@/lib/session";
import { logAudit } from "@/lib/audit";

export async function POST(request: Request) {
  const who = await currentUsername();
  const body = (await request.json().catch(() => ({}))) as { reason?: string };
  if (who) await logAudit(request, { action: "logout", entity: "login", actor: who, detail: body.reason === "idle" ? "automatisch wegen Inaktivität" : undefined });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE_NAME, "", { path: "/", maxAge: 0 });
  return res;
}
