"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { IDLE_MS, WARN_BEFORE_MS, HEARTBEAT_MS } from "@/lib/session-config";

// Meldet Admins nach Inaktivität automatisch ab (die Sitzung läuft zusätzlich serverseitig ab).
// Aktive Nutzer melden sich regelmässig beim Server, damit die Sitzung beim Schreiben langer Texte nicht ausläuft.
export default function IdleLogout() {
  const router = useRouter();
  const last = useRef(Date.now()); // letzte Aktivität im Browser
  const beat = useRef(Date.now()); // letzte Meldung an den Server
  const [warnLeft, setWarnLeft] = useState<number | null>(null); // Sekunden bis zur Abmeldung

  useEffect(() => {
    let done = false;
    const ping = () => { beat.current = Date.now(); fetch("/api/admin/me", { cache: "no-store" }).catch(() => {}); };
    const activity = () => { if (!done) last.current = Date.now(); };
    const events = ["mousedown", "keydown", "touchstart", "scroll", "mousemove"] as const;
    events.forEach((e) => window.addEventListener(e, activity, { passive: true }));

    async function logout() {
      done = true;
      await fetch("/api/auth/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason: "idle" }) }).catch(() => {});
      router.push("/admin/login?timeout=1");
      router.refresh();
    }

    const timer = setInterval(() => {
      if (done) return;
      const idle = Date.now() - last.current;
      // Vor Ablauf der Server-Frist abmelden (1 Minute Reserve)
      if (idle >= IDLE_MS - 60_000) { void logout(); return; }
      setWarnLeft(idle >= IDLE_MS - WARN_BEFORE_MS ? Math.max(0, Math.round((IDLE_MS - 60_000 - idle) / 1000)) : null);
      // Aktiv seit der letzten Meldung: Sitzung auf dem Server verlängern
      if (idle < HEARTBEAT_MS && Date.now() - beat.current >= HEARTBEAT_MS) ping();
    }, 10_000);

    return () => { done = true; clearInterval(timer); events.forEach((e) => window.removeEventListener(e, activity)); };
  }, [router]);

  if (warnLeft === null) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.45)" }} role="alertdialog" aria-labelledby="idle-title" data-testid="idle-warning">
      <div className="glass-card p-5 max-w-sm w-full text-center">
        <h2 id="idle-title" className="font-bold mb-1">Noch da?</h2>
        <p className="text-sm mb-4" style={{ color: "var(--text-secondary)" }}>
          Aus Sicherheitsgründen wirst du in {Math.max(1, Math.ceil(warnLeft / 60))} Min. wegen Inaktivität abgemeldet. Nicht gespeicherte Änderungen gehen verloren.
        </p>
        <button className="px-4 py-2 rounded-xl text-sm font-semibold" style={{ background: "var(--accent-hex)", color: "var(--accent-foreground)" }}
          onClick={() => { last.current = Date.now(); beat.current = Date.now(); fetch("/api/admin/me", { cache: "no-store" }).catch(() => {}); setWarnLeft(null); }}>
          Angemeldet bleiben
        </button>
      </div>
    </div>
  );
}
