import CopyButton from "@/components/CopyButton";
import type { Membership } from "@/lib/membership";

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <div className="min-w-0">
        <p className="text-[11px]" style={{ color: "var(--text-secondary)" }}>{label}</p>
        <p className="text-sm font-semibold break-words">{value}</p>
      </div>
      <CopyButton text={value} label={label} />
    </div>
  );
}

export default function MembershipFeeCard({ m }: { m: Membership }) {
  const hasTwint = Boolean(m.twintNumber || m.twintQrUrl);
  const hasBank = Boolean(m.iban);
  return (
    <section className="glass-card p-5" data-testid="membership-fee">
      <h2 className="text-lg font-bold tracking-tight">Mitgliederbeitrag</h2>
      <p className="text-sm mt-1" style={{ color: "var(--text-secondary)" }}>
        <span className="font-bold" style={{ color: "var(--text-primary)" }}>CHF {m.amount}</span> pro Jahr
        {m.dueNote ? ` · ${m.dueNote}` : ""}
      </p>

      {m.notice && (
        <p className="mt-3 text-sm font-semibold rounded-xl p-3" role="note" data-testid="fee-notice" style={{ background: "rgba(255,149,0,0.12)", color: "#b26a00" }}>
          {m.notice}
        </p>
      )}

      {!hasTwint && !hasBank && (
        <p className="text-sm mt-3" style={{ color: "var(--text-secondary)" }}>Die Zahlungsangaben folgen in Kürze.</p>
      )}

      <div className="grid gap-3 mt-3 md:grid-cols-2 lg:grid-cols-2">
        {hasTwint && (
          <div className="p-3 rounded-xl" style={{ background: "var(--surface-subtle)" }} data-testid="fee-twint">
            <h3 className="font-semibold text-sm mb-1">Twint</h3>
            {m.twintQrUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={m.twintQrUrl} alt="Twint QR-Code" className="w-40 h-40 object-contain rounded-lg bg-white p-1 my-2" />
            )}
            {m.twintNumber && <Row label="Twint-Nummer" value={m.twintNumber} />}
            {m.reference && <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>Mitteilung: {m.reference}</p>}
          </div>
        )}
        {hasBank && (
          <div className="p-3 rounded-xl" style={{ background: "var(--surface-subtle)" }} data-testid="fee-bank">
            <h3 className="font-semibold text-sm mb-1">Banküberweisung</h3>
            <Row label="IBAN" value={m.iban} />
            {m.recipient && <Row label="Empfänger" value={m.recipient} />}
            {m.street && <Row label="Strasse und Nr." value={m.street} />}
            {m.city && <Row label="PLZ und Ort" value={m.city} />}
            {m.bank && <p className="text-xs py-1.5" style={{ color: "var(--text-secondary)" }}>Bank: {m.bank}</p>}
            {m.reference && <Row label="Zahlungszweck" value={m.reference} />}
          </div>
        )}
      </div>
    </section>
  );
}
