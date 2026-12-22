import { getSetting, setSetting } from "@/lib/db";

// Mitgliederbeitrag: Zahlungsangaben, im Admin pflegbar (Tabelle app_settings, Schlüssel "membership").
export type Membership = {
  amount: string; // Betrag in CHF, z.B. "98"
  dueNote: string; // optional, z.B. "Fällig bis 31. Januar"
  twintNumber: string; // Twint-Nummer (leer = Twint wird nicht angezeigt)
  twintQrUrl: string; // optional: Bild-Adresse eines QR-Codes
  iban: string;
  recipient: string; // Empfänger der Überweisung (Kontoinhaber)
  street: string; // Adresse des Empfängers: Strasse und Nr. (Banken verlangen Strasse und Ort in getrennten Feldern)
  city: string; // Adresse des Empfängers: PLZ und Ort
  bank: string; // optional
  reference: string; // Zahlungszweck
  notice: string; // Wichtiger Hinweis an die Mitglieder (leer = kein Hinweis)
};

export const EMPTY_MEMBERSHIP: Membership = {
  amount: "98", dueNote: "", twintNumber: "", twintQrUrl: "", iban: "", recipient: "", street: "", city: "", bank: "", reference: "",
  notice: "Wichtig: Bitte gib bei der Zahlung unbedingt deine Personalien an (Vor- und Nachname, Adresse), damit wir deine Zahlung zuordnen können. Das gilt auch bei Twint, zum Beispiel in der Mitteilung.",
};

const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");

export function cleanMembership(raw: unknown): Membership {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const amount = clip(r.amount, 10).replace(/[^\d.,]/g, "") || EMPTY_MEMBERSHIP.amount;
  const qr = clip(r.twintQrUrl, 500);
  return {
    amount,
    dueNote: clip(r.dueNote, 100),
    twintNumber: clip(r.twintNumber, 40),
    twintQrUrl: /^(https:\/\/|\/api\/e2e-blob\?)/.test(qr) ? qr : "",
    iban: clip(r.iban, 40).toUpperCase(),
    recipient: clip(r.recipient, 100),
    street: clip(r.street, 100),
    city: clip(r.city, 100),
    bank: clip(r.bank, 100),
    reference: clip(r.reference, 100),
    notice: typeof r.notice === "string" ? clip(r.notice, 400) : EMPTY_MEMBERSHIP.notice,
  };
}

export async function getMembership(): Promise<Membership> {
  try {
    const raw = await getSetting("membership");
    return raw ? cleanMembership(JSON.parse(raw)) : EMPTY_MEMBERSHIP;
  } catch {
    return EMPTY_MEMBERSHIP;
  }
}

export async function saveMembership(m: Membership): Promise<void> {
  await setSetting("membership", JSON.stringify(m));
}
