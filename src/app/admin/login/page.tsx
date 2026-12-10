"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";

export default function AdminLoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => { setTimedOut(new URLSearchParams(window.location.search).get("timeout") === "1"); }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (res.ok) {
        router.push("/admin");
        router.refresh();
      } else {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "Anmeldung fehlgeschlagen");
      }
    } catch {
      setError("Netzwerkfehler");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-[70vh] flex items-center justify-center">
      <form onSubmit={submit} className="glass-card p-6 w-full max-w-sm">
        <Image src="/logo.png" alt="DOC Bern" width={64} height={64} className="mx-auto mb-4 rounded-2xl" />
        <h1 className="text-xl font-bold text-center mb-1">Admin-Bereich</h1>
        <p className="text-sm text-center mb-5" style={{ color: "var(--text-secondary)" }}>
          Bitte mit deinem Benutzernamen anmelden
        </p>
        <input
          type="text"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="Benutzername"
          autoFocus
          autoCapitalize="none"
          autoComplete="username"
          className="w-full px-4 py-3 rounded-xl text-sm mb-3 outline-none"
          style={{ background: "var(--field-bg)" }}
        />
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Passwort"
          autoComplete="current-password"
          className="w-full px-4 py-3 rounded-xl text-sm mb-3 outline-none"
          style={{ background: "var(--field-bg)" }}
        />
        {timedOut && !error && (
          <p className="text-sm mb-3 font-semibold" role="status" data-testid="timeout-notice" style={{ color: "#b26a00" }}>
            Aus Sicherheitsgründen wurdest du wegen Inaktivität abgemeldet. Bitte melde dich erneut an.
          </p>
        )}
        {error && (
          <p className="text-xs mb-3 text-center" style={{ color: "#ff3b30" }}>
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={loading}
          className="w-full py-3 rounded-xl text-sm font-semibold text-white disabled:opacity-60"
          style={{ background: "var(--accent-hex)", color: "var(--accent-foreground)" }}
        >
          {loading ? "Anmelden…" : "Anmelden"}
        </button>
      </form>
    </div>
  );
}
