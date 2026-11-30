"use client";

import { useState } from "react";

export default function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 1800);
    } catch {
      // Zwischenablage nicht erlaubt: der Text bleibt sichtbar und kann von Hand kopiert werden
    }
  }
  return (
    <button type="button" onClick={copy} aria-label={`${label} kopieren`}
      className="flex-shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold"
      style={{ background: "rgba(var(--accent), 0.1)", color: "var(--accent-text)" }}>
      {done ? "Kopiert ✓" : "Kopieren"}
    </button>
  );
}
