"use client";

import { useEffect, useState } from "react";
import AdminNav from "@/components/AdminNav";
import { missingLegal, type LegalInfo } from "@/lib/legal-info";

const inputCls = "w-full px-3 py-2.5 rounded-xl text-sm outline-none bg-black/[0.04]";
const FIELDS: { key: keyof LegalInfo; label: string; hint?: string; type?: string }[] = [
  { key: "name", label: "Name des Clubs *", hint: "Genau wie in den Statuten" },
  { key: "street", label: "Strasse und Nr. *", hint: "Postadresse des Clubs, zum Beispiel die Adresse des Präsidiums. Sie ist öffentlich sichtbar" },
  { key: "city", label: "PLZ und Ort *" },
  { key: "email", label: "E-Mail *", hint: "Für Fragen und Datenschutz-Anliegen, zum Beispiel wenn jemand ein Foto entfernt haben möchte", type: "email" },
  { key: "phone", label: "Telefon (optional)", type: "tel" },
  { key: "responsible", label: "Vertreten durch (optional)", hint: "z.B. «Vorname Name, Präsidium»" },
  { key: "dbCountry", label: "Land, in dem die Datenbank liegt *", hint: "Steht in Vercel unter Storage bei der Datenbank (Region), z.B. «Deutschland» oder «USA»" },
];

export default function LegalAdminPage() {
  const [info, setInfo] = useState<LegalInfo | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/admin/legal")
      .then(async (r) => ({ ok: r.ok, d: await r.json() }))
      .then(({ ok, d }) => (ok ? setInfo(d.legal) : setError(d.error || "Laden fehlgeschlagen")))
      .catch(() => setError("Laden fehlgeschlagen"));
  }, []);

  async function save() {
    if (!info) return;
    setSaving(true); setMsg(""); setError("");
    const res = await fetch("/api/admin/legal", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(info) });
    setSaving(false);
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return setError(d.error || "Speichern fehlgeschlagen");
    setInfo(d.legal);
    setMsg(missingLegal(d.legal).length ? "Gespeichert. Für die Mitglieder ist noch nichts sichtbar." : "Gespeichert. Die Fusszeile ist auf allen Seiten sichtbar.");
  }

  const missing = info ? missingLegal(info) : [];

  return (
    <div>
      <AdminNav />
      <h1 className="text-2xl font-bold tracking-tight mb-1 px-1">Rechtliches</h1>
      <p className="text-xs mb-4 px-1" style={{ color: "var(--text-secondary)" }}>
        Angaben für Impressum und Datenschutz. Sind alle Pflichtfelder (*) ausgefüllt, erscheint unten auf jeder Seite eine kleine Fusszeile.
      </p>
      {error && <p className="text-sm mb-3 px-1" style={{ color: "#ff3b30" }} role="alert">{error}</p>}
      {!info ? !error && <p className="text-sm px-1" style={{ color: "var(--text-secondary)" }}>Lädt…</p> : (
        <div className="glass-card p-4 space-y-3">
          {FIELDS.map((f) => (
            <label key={f.key} className="block">
              <span className="text-xs font-semibold">{f.label}</span>
              <input type={f.type ?? "text"} className={`${inputCls} mt-1`} value={info[f.key]} onChange={(e) => setInfo({ ...info, [f.key]: e.target.value })} />
              {f.hint && <span className="text-[11px]" style={{ color: "var(--text-secondary)" }}>{f.hint}</span>}
            </label>
          ))}
          {missing.length > 0 && (
            <p className="text-sm font-semibold rounded-xl p-3" data-testid="legal-incomplete" style={{ background: "rgba(255,149,0,0.12)", color: "#b26a00" }}>
              Es fehlt noch: {missing.join(", ")}. Solange erscheint die Fusszeile nicht.
            </p>
          )}
          {msg && <p className="text-sm" style={{ color: "var(--accent-text)" }} role="status">{msg}</p>}
          <div className="flex items-center gap-4">
            <button onClick={save} disabled={saving} className="px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-50"
              style={{ background: "var(--accent-hex)", color: "var(--accent-foreground)" }}>
              {saving ? "Speichert…" : "Speichern"}
            </button>
            <a href="/rechtliches" target="_blank" rel="noopener" className="text-sm font-semibold" style={{ color: "var(--accent-text)" }}>Seite ansehen</a>
          </div>
        </div>
      )}
    </div>
  );
}
