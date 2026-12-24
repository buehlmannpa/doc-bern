"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import AdminNav from "@/components/AdminNav";
import { SITE_THEMES, type SiteTheme } from "@/lib/site-themes";

export default function DesignAdminPage() {
  const router = useRouter();
  const [theme, setTheme] = useState<SiteTheme | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/admin/theme")
      .then(async (r) => ({ ok: r.ok, d: await r.json() }))
      .then(({ ok, d }) => (ok ? setTheme(d.theme) : setError(d.error || "Laden fehlgeschlagen")))
      .catch(() => setError("Laden fehlgeschlagen"));
  }, []);

  async function choose(next: SiteTheme, label: string) {
    setSaving(true); setMsg(""); setError("");
    try {
      const res = await fetch("/api/admin/theme", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ theme: next }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Speichern fehlgeschlagen");
      setTheme(d.theme);
      setMsg(next === "none" ? `${label} ist ausgeschaltet. Die App erscheint im normalen Design.` : `${label} ist eingeschaltet und für alle Mitglieder sichtbar.`);
      router.refresh(); // damit das neue Design beim Wechsel zur App ohne Neuladen gilt
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <AdminNav />
      <h1 className="text-2xl font-bold tracking-tight mb-1 px-1">Design</h1>
      <p className="text-xs mb-4 px-1" style={{ color: "var(--text-secondary)" }}>
        Festliche Designs für die App. Es ist immer höchstens eines eingeschaltet. Der Admin-Bereich bleibt, wie er ist.
      </p>
      {error && <p className="text-sm mb-3 px-1" style={{ color: "#ff3b30" }} role="alert">{error}</p>}
      {msg && <p className="text-sm mb-3 px-1" style={{ color: "var(--accent-text)" }} role="status">{msg}</p>}
      <div className="space-y-3">
        {SITE_THEMES.map((t) => {
          const on = theme === t.id;
          return (
            <div key={t.id} className="glass-card no-press p-5 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-bold text-base mb-0.5">{t.label}</h2>
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>{t.description}</p>
                {on && <a href="/" target="_blank" rel="noopener" className="inline-block mt-2 text-xs font-semibold" style={{ color: "var(--accent-text)" }}>App ansehen</a>}
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={`${t.label} einschalten`}
                onClick={() => choose(on ? "none" : t.id, t.label)}
                disabled={saving || theme === null}
                className="relative w-14 h-8 rounded-full transition-colors flex-shrink-0 disabled:opacity-50"
                style={{ background: on ? "var(--accent-hex)" : "rgba(120,120,128,0.32)" }}
              >
                <span className="absolute top-1 left-1 w-6 h-6 rounded-full bg-white transition-transform" style={{ transform: on ? "translateX(24px)" : "translateX(0)" }} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
