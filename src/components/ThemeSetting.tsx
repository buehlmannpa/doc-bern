"use client";

import { useTheme, type ThemeMode } from "@/components/ThemeProvider";

const themeOptions: { value: ThemeMode; label: string }[] = [
  { value: "light", label: "Hell" },
  { value: "dark", label: "Dunkel" },
  { value: "auto", label: "Automatisch" },
];

/** Einstellung Hell, Dunkel oder automatisch */
export default function ThemeSetting() {
  const { themeMode, setThemeMode } = useTheme();

  return (
    <section className="glass-card p-5">
      <h2 className="font-bold text-base mb-1">Erscheinungsbild</h2>
      <p className="text-sm mb-4" style={{ color: "var(--text-secondary)" }}>
        Wähle Hell, Dunkel oder automatisch nach deinem Gerät.
      </p>
      <div className="p-1 rounded-2xl flex gap-1" style={{ background: "var(--field-bg)" }}>
        {themeOptions.map((opt) => {
          const active = themeMode === opt.value;
          return (
            <button
              key={opt.value}
              onClick={() => setThemeMode(opt.value)}
              className="flex-1 py-2 rounded-xl text-sm font-semibold transition-all"
              style={{
                background: active ? "var(--accent-hex)" : "transparent",
                color: active ? "var(--accent-foreground)" : "var(--text-secondary)",
              }}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </section>
  );
}
