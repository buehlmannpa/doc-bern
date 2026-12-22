"use client";

import { useEffect, useState } from "react";
import AdminNav from "@/components/AdminNav";
import ImageField from "@/components/ImageField";
import { settleUploads } from "@/lib/upload-tracker";
import type { Membership } from "@/lib/membership";

const inputCls = "w-full px-3 py-2.5 rounded-xl text-sm outline-none bg-black/[0.04]";
const FIELDS: { key: keyof Membership; label: string; hint?: string }[] = [
  { key: "amount", label: "Betrag (CHF pro Jahr)" },
  { key: "dueNote", label: "Frist (optional)", hint: "z.B. «Fällig bis 31. Januar»" },
  { key: "twintNumber", label: "Twint-Nummer", hint: "Leer lassen, wenn Twint nicht angezeigt werden soll (auch ohne QR-Code)" },
  { key: "iban", label: "IBAN", hint: "Leer lassen, wenn keine Banküberweisung angezeigt werden soll" },
  { key: "recipient", label: "Empfänger der Überweisung", hint: "Kontoinhaber, genau wie bei der Bank eingetragen" },
  { key: "street", label: "Adresse des Empfängers: Strasse und Nr." },
  { key: "city", label: "Adresse des Empfängers: PLZ und Ort" },
  { key: "bank", label: "Bank (optional)" },
  { key: "reference", label: "Zahlungszweck", hint: "z.B. «Mitgliederbeitrag 2027, Vor- und Nachname»" },
  { key: "notice", label: "Wichtiger Hinweis an die Mitglieder", hint: "Wird auf der Startseite hervorgehoben. Leer lassen, um keinen Hinweis zu zeigen" },
];

export default function MembershipAdminPage() {
  const [m, setM] = useState<Membership | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/admin/membership").then((r) => r.json()).then((d) => setM(d.membership));
  }, []);

  async function save() {
    if (!m) return;
    setSaving(true); setMsg(""); setError("");
    const res = await fetch("/api/admin/membership", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(m) });
    setSaving(false);
    if (res.ok) { const saved = (await res.json()).membership as Membership; setM(saved); await settleUploads(saved.twintQrUrl ? [saved.twintQrUrl] : []); setMsg("Gespeichert. Die Angaben sind auf der Startseite sichtbar."); }
    else setError((await res.json().catch(() => ({}))).error || "Speichern fehlgeschlagen");
  }

  // Ohne Name und Adresse des Empfängers nehmen viele Banken die Überweisung nicht an
  const missing = m?.iban.trim()
    ? [!m.recipient.trim() && "Empfänger", !m.street.trim() && "Strasse und Nr.", !m.city.trim() && "PLZ und Ort"].filter(Boolean)
    : [];

  return (
    <div>
      <AdminNav />
      <h1 className="text-2xl font-bold tracking-tight mb-1 px-1">Mitgliederbeitrag</h1>
      <p className="text-xs mb-4 px-1" style={{ color: "var(--text-secondary)" }}>
        Wird auf der Startseite angezeigt. Twint und Banküberweisung erscheinen nur, wenn die Angaben ausgefüllt sind.
      </p>
      {!m ? <p className="text-sm px-1" style={{ color: "var(--text-secondary)" }}>Lädt…</p> : (
        <div className="glass-card p-4 space-y-3">
          {FIELDS.map((f) => (
            <label key={f.key} className="block">
              <span className="text-xs font-semibold">{f.label}</span>
              <input className={`${inputCls} mt-1`} value={m[f.key]} onChange={(e) => setM({ ...m, [f.key]: e.target.value })} />
              {f.hint && <span className="text-[11px]" style={{ color: "var(--text-secondary)" }}>{f.hint}</span>}
            </label>
          ))}
          <div>
            <span className="text-xs font-semibold block mb-1">Twint-QR-Code (Bild, optional)</span>
            {/* Hohe Qualität, damit der Code scannbar bleibt */}
            <ImageField value={m.twintQrUrl} onChange={(u) => setM({ ...m, twintQrUrl: u || "" })} maxEdge={800} targetKb={300} minQuality={0.85} />
          </div>
          {missing.length > 0 && (
            <p className="text-sm font-semibold rounded-xl p-3" data-testid="bank-incomplete" style={{ background: "rgba(255,149,0,0.12)", color: "#b26a00" }}>
              Für die Banküberweisung fehlt noch: {missing.join(", ")}. Ohne diese Angaben klappt die Überweisung bei vielen Banken nicht.
            </p>
          )}
          {error && <p className="text-sm" style={{ color: "#ff3b30" }} role="alert">{error}</p>}
          {msg && <p className="text-sm" style={{ color: "var(--accent-text)" }} role="status">{msg}</p>}
          <button onClick={save} disabled={saving} className="px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-50"
            style={{ background: "var(--accent-hex)", color: "var(--accent-foreground)" }}>
            {saving ? "Speichert…" : "Speichern"}
          </button>
        </div>
      )}
    </div>
  );
}
