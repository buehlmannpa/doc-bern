// Angaben für Impressum und Datenschutz (ohne Datenbank, wird auch im Browser verwendet).
export type LegalInfo = {
  name: string; // offizieller Name des Clubs, wie in den Statuten
  street: string;
  city: string;
  email: string;
  phone: string; // optional
  responsible: string; // optional: Vertretung, z.B. Präsidium
  dbCountry: string; // Land, in dem die Datenbank liegt (Art. 19 Abs. 4 DSG verlangt die Angabe des Staates)
};

export const EMPTY_LEGAL: LegalInfo = { name: "", street: "", city: "", email: "", phone: "", responsible: "", dbCountry: "" };

export const LEGAL_LABELS: Record<keyof LegalInfo, string> = {
  name: "Name des Clubs", street: "Strasse und Nr.", city: "PLZ und Ort", email: "E-Mail", phone: "Telefon", responsible: "Vertretung", dbCountry: "Land der Datenbank",
};

const REQUIRED: (keyof LegalInfo)[] = ["name", "street", "city", "email", "dbCountry"];
const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>".]{2,}$/;

export function cleanLegal(raw: unknown): LegalInfo {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out = { ...EMPTY_LEGAL };
  for (const k of Object.keys(out) as (keyof LegalInfo)[]) {
    const v = r[k];
    out[k] = typeof v === "string" ? v.trim().slice(0, 120) : "";
  }
  return out;
}

/** Welche Pflichtangaben fehlen noch? Leer = vollständig, dann erscheint die Fusszeile. */
export function missingLegal(info: LegalInfo): string[] {
  return REQUIRED.filter((k) => (k === "email" ? !EMAIL_RE.test(info.email.trim()) : !info[k].trim())).map((k) => LEGAL_LABELS[k]);
}
