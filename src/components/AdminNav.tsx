"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import IdleLogout from "@/components/IdleLogout";

type Me = { username: string; name: string; role: "superadmin" | "admin" } | null;

export default function AdminNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [me, setMe] = useState<Me>(null);

  useEffect(() => {
    fetch("/api/admin/me")
      .then(async (r) => {
        // Anmeldung nicht mehr gültig (z. B. Konto gelöscht): Cookie entfernen und zur Anmeldung
        if (r.status === 401) {
          await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
          router.push("/admin/login");
          router.refresh();
          return;
        }
        setMe((await r.json()).user ?? null);
      })
      .catch(() => setMe(null));
  }, [router]);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/admin/login");
    router.refresh();
  }

  const links = [
    { href: "/admin", label: "Übersicht" },
    { href: "/admin/events", label: "Events" },
    { href: "/admin/news", label: "News" },
    { href: "/admin/actions", label: "Rabattaktion" },
    { href: "/admin/partners", label: "Partner" },
    { href: "/admin/board", label: "Vorstand" },
    { href: "/admin/membership", label: "Beitrag" },
    { href: "/admin/design", label: "Design" },
    ...(me?.role === "superadmin"
      ? [{ href: "/admin/users", label: "Benutzer" }, { href: "/admin/images", label: "Bilder" }, { href: "/admin/log", label: "Protokoll" }, { href: "/admin/legal", label: "Rechtliches" }]
      : []),
  ];

  return (
    <div className="mb-5">
      <IdleLogout />
      <div className="glass-card p-2 flex items-center gap-1 flex-wrap">
        {links.map((l) => {
          const active = pathname === l.href;
          return (
            <Link
              key={l.href}
              href={l.href}
              className="px-3 py-1.5 rounded-xl text-sm font-semibold transition-all"
              style={{
                background: active ? "var(--accent-hex)" : "transparent",
                color: active ? "var(--accent-foreground)" : "var(--text-secondary)",
              }}
            >
              {l.label}
            </Link>
          );
        })}
        <button
          onClick={logout}
          className="ml-auto px-3 py-1.5 rounded-xl text-sm font-semibold"
          style={{ color: "#ff3b30" }}
        >
          Abmelden
        </button>
      </div>
      {me && (
        <p className="text-[11px] mt-1.5 px-2" style={{ color: "var(--text-secondary)" }}>
          Angemeldet als <strong>{me.name || me.username}</strong>
          {me.role === "superadmin" ? " · Super-Admin" : ""}
        </p>
      )}
    </div>
  );
}
