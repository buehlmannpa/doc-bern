"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// Unauffällige Fusszeile auf allen öffentlichen Seiten
export default function LegalFooter({ name, year }: { name: string; year: string }) {
  const pathname = usePathname();
  if (pathname.startsWith("/admin")) return null;
  return (
    <footer className="mt-8 px-1 text-center text-[11px]" style={{ color: "var(--text-secondary)" }} data-testid="legal-footer">
      © {year} {name}
      <span aria-hidden="true"> · </span>
      <Link href="/rechtliches#impressum" className="inline-block py-2">Impressum</Link>
      <span aria-hidden="true"> · </span>
      <Link href="/rechtliches#datenschutz" className="inline-block py-2">Datenschutz</Link>
    </footer>
  );
}
