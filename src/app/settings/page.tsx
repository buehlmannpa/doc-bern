import ThemeSetting from "@/components/ThemeSetting";
import VersionInfo from "@/components/VersionInfo";

export default function SettingsPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight px-1">Einstellungen</h1>

      <ThemeSetting />

      {/* Über */}
      <section className="glass-card p-5">
        <h2 className="font-bold text-base mb-1">Über DOC Bern</h2>
        <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
          Ducati Official Club Bern – Die Community für Ducati-Enthusiasten in und um Bern.
        </p>
      </section>

      <VersionInfo />
    </div>
  );
}
