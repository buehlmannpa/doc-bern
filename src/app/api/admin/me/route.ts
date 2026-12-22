import { NextResponse } from "next/server";
import { currentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

// 401 = keine gültige Anmeldung (mehr), z. B. weil das Konto gelöscht wurde. 503 = konnte nicht geprüft werden.
export async function GET() {
  try {
    const user = await currentUser();
    if (!user) return NextResponse.json({ user: null }, { status: 401 });
    return NextResponse.json({ user });
  } catch {
    return NextResponse.json({ user: null }, { status: 503 });
  }
}
