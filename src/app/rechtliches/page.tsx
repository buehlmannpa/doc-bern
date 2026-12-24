import type { Metadata } from "next";
import { getLegal } from "@/lib/legal";
import { missingLegal } from "@/lib/legal-info";
import { RETENTION_DAYS } from "@/lib/audit";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Rechtliches – DOC Bern" };

// Bei jeder inhaltlichen Änderung am Text anpassen
const STAND = "23. Dezember 2026";

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="glass-card p-5 scroll-mt-20 lg:scroll-mt-6">
      <h2 className="font-bold text-base mb-3">{title}</h2>
      <div className="space-y-4 text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>{children}</div>
    </section>
  );
}

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <h3 className="font-semibold" style={{ color: "var(--text-primary)" }}>{title}</h3>
      {children}
    </div>
  );
}

export default async function LegalPage() {
  const info = await getLegal();
  const missing = missingLegal(info);
  const val = (v: string) => v || "[Angabe fehlt noch]";
  const mail = info.email ? <a href={`mailto:${info.email}`} className="underline break-words">{info.email}</a> : <>{val("")}</>;

  return (
    <div className="space-y-6 lg:max-w-3xl">
      <h1 className="text-2xl font-bold tracking-tight px-1">Rechtliches</h1>
      {missing.length > 0 && (
        <p className="text-sm font-semibold rounded-xl p-3" data-testid="legal-draft" style={{ background: "rgba(255,149,0,0.12)", color: "#b26a00" }}>
          Entwurf: Es fehlen noch Angaben.
        </p>
      )}

      <Section id="impressum" title="Impressum">
        <address className="not-italic">
          <span className="font-semibold" style={{ color: "var(--text-primary)" }}>{val(info.name)}</span><br />
          {val(info.street)}<br />
          {val(info.city)}, Schweiz<br />
          E-Mail: {mail}
          {info.phone && <><br />Telefon: <a href={`tel:${info.phone.replace(/[^\d+]/g, "")}`} className="underline">{info.phone}</a></>}
          {info.responsible && <><br />Vertreten durch: {info.responsible}</>}
        </address>
        <p>Diese App wird vom Club betrieben und nicht von Ducati.</p>
      </Section>

      <Section id="datenschutz" title="Datenschutz">
        <p>
          Du brauchst für diese App kein Konto. Wir verwenden keine Werbung, keine Besucher-Statistik und kein Tracking. Beim Besuch der App setzen wir keine Cookies.
        </p>
        <Part title="Wer ist verantwortlich?">
          <p>Verantwortlich ist der Club mit den Angaben im Impressum. Bei Fragen zum Datenschutz schreibst du an {mail}.</p>
        </Part>
        <Part title="Welche Daten bearbeiten wir und wozu?">
          <ul className="list-disc pl-5 space-y-1.5">
            <li><b>Aufruf der App:</b> IP-Adresse, Zeitpunkt, aufgerufene Seite und Angaben zu Browser und Gerät. Das ist nötig, um die App auszuliefern und vor Angriffen zu schützen.</li>
            <li><b>Darstellung:</b> Deine Wahl «Hell», «Dunkel» oder «Automatisch» wird nur auf deinem Gerät gespeichert.</li>
            <li><b>Clubleben:</b> Namen, Funktionen und Fotos des Vorstands, Bilder von Anlässen sowie Kontaktangaben von Partnern. Wir zeigen sie, um über den Club zu informieren.</li>
            <li><b>Mitgliederbeitrag:</b> Du bezahlst in deiner Twint-App oder bei deiner Bank, nicht in dieser App. Die Angaben aus der Zahlung (zum Beispiel Name, Adresse und Betrag) verwenden wir, um sie dir zuzuordnen, und für die Buchhaltung.</li>
            <li><b>Admin-Bereich (nur für Personen, die Inhalte pflegen):</b> Name, Benutzername und Passwort (nur verschlüsselt als Prüfwert), ein notwendiges Cookie für die Anmeldung sowie ein Protokoll mit Aktion, Zeitpunkt, IP-Adresse und Gerätetyp. Auch fehlgeschlagene Anmeldungen werden protokolliert. Das dient der Sicherheit.</li>
          </ul>
        </Part>
        <Part title="Wer erhält Daten, auch im Ausland?">
          <p>Wir verkaufen keine Daten. Für den Betrieb arbeiten wir mit diesen Anbietern:</p>
          <ul className="list-disc pl-5 space-y-1.5">
            <li><b>Vercel Inc., USA:</b> Betrieb der App und Speicher für Bilder. Die Server stehen in den USA, ausgeliefert wird die App über ein weltweites Netz.</li>
            <li><b>Neon (Databricks, Inc., USA):</b> Datenbank. Standort: {val(info.dbCountry)}. Ein Zugriff aus den USA ist möglich.</li>
          </ul>
          <p>Beide Anbieter erklären, dass sie das Swiss-U.S. Data Privacy Framework einhalten. Der Bundesrat anerkennt den Datenschutz bei Unternehmen, die danach zertifiziert sind, als angemessen.</p>
        </Part>
        <Part title="Links zu anderen Diensten">
          <p>Links zu Google Maps, Google Kalender und den Websites unserer Partner öffnen sich erst, wenn du sie antippst. Dann gelten die Datenschutzbestimmungen dieser Anbieter.</p>
        </Part>
        <Part title="Wie lange bewahren wir Daten auf?">
          <p>Inhalte und Bilder bleiben, bis wir sie löschen. Einträge im Protokoll des Admin-Bereichs löschen wir nach {RETENTION_DAYS} Tagen. Zahlungsbelege bewahren wir so lange auf, wie es das Gesetz verlangt.</p>
        </Part>
        <Part title="Deine Rechte">
          <p>Du kannst Auskunft über deine Daten verlangen und sie berichtigen oder löschen lassen. Eine Einwilligung kannst du jederzeit widerrufen.</p>
          <p><b>Bist du auf einem Foto und möchtest das nicht?</b> Schreib an {mail}, dann entfernen wir es.</p>
          <p>Du kannst dich auch an den Eidgenössischen Datenschutz- und Öffentlichkeitsbeauftragten (EDÖB) wenden.</p>
        </Part>
        <p>Wir passen diese Erklärung an, wenn sich etwas ändert. Es gilt die hier veröffentlichte Fassung.</p>
      </Section>

      <Section id="urheberrecht" title="Urheberrecht und Haftung">
        <p>Texte, Bilder und Logos in dieser App gehören dem Club oder den jeweiligen Inhabern. Bitte verwende sie nur mit deren Zustimmung weiter.</p>
        <p>Ducati und die Ducati-Logos sind Marken der Ducati Motor Holding S.p.A. TWINT ist eine Marke der TWINT AG. Weitere Marken gehören ihren Inhabern.</p>
        <p>Wir pflegen die Inhalte sorgfältig, können aber nicht garantieren, dass Termine, Öffnungszeiten und Vorteile immer vollständig und aktuell sind. Für verlinkte Websites sind deren Betreiber verantwortlich.</p>
      </Section>

      <p className="text-xs px-1" style={{ color: "var(--text-secondary)" }}>Stand: {STAND}</p>
    </div>
  );
}
