import { RELEASES, devBuild, type Release } from "@/lib/version";

const dateOf = (r: Release) =>
  r.date
    ? new Date(`${r.date}T12:00:00Z`).toLocaleDateString("de-CH", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    : "in Vorbereitung";

function Changes({ items }: { items: string[] }) {
  return (
    <ul className="list-disc pl-4 space-y-1 text-sm" style={{ color: "var(--text-secondary)" }}>
      {items.map((c) => <li key={c}>{c}</li>)}
    </ul>
  );
}

/** Aktuelle Version mit den Neuerungen, frühere Versionen zum Aufklappen */
export default function VersionInfo() {
  const [current, ...older] = RELEASES;
  const build = devBuild();
  return (
    <section id="version" className="glass-card no-press p-5 scroll-mt-24" data-testid="version">
      <div className="flex items-baseline justify-between gap-3 mb-3">
        <h2 className="font-bold text-base">Version {current.version}</h2>
        <span className="text-xs text-right" style={{ color: "var(--text-secondary)" }}>{dateOf(current)}</span>
      </div>
      <Changes items={current.changes} />
      {build && <p className="mt-3 text-xs break-words" style={{ color: "var(--text-secondary)" }}>Test-Stand: {build}</p>}
      <details className="mt-4 pt-3 border-t" style={{ borderColor: "var(--hairline)" }}>
        <summary className="cursor-pointer py-1 text-sm font-semibold" style={{ color: "var(--accent-text)" }}>Frühere Versionen</summary>
        <div className="mt-3 space-y-4">
          {older.map((r) => (
            <div key={r.version}>
              <div className="flex items-baseline justify-between gap-3 mb-1">
                <h3 className="font-semibold text-sm">Version {r.version}</h3>
                <span className="text-xs text-right" style={{ color: "var(--text-secondary)" }}>{dateOf(r)}</span>
              </div>
              <Changes items={r.changes} />
            </div>
          ))}
        </div>
      </details>
    </section>
  );
}
