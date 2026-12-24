import releases from "@/lib/releases.json";

// Versionen der App, neuste zuerst. Einzige Stelle für die Versionsnummer: src/lib/releases.json
// date = Tag des Releases auf Prod, null = noch in Vorbereitung (nur auf DEV zu sehen).
export type Release = { version: string; date: string | null; changes: string[] };

export const RELEASES: Release[] = releases;
export const APP_VERSION = RELEASES[0].version;

/** Genauer Code-Stand für Tests auf DEV, z.B. "develop · 1ef3c38". Auf Prod genügt die Version. */
export function devBuild(): string | null {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA;
  if (!sha || process.env.VERCEL_ENV === "production") return null;
  return [process.env.VERCEL_GIT_COMMIT_REF, sha.slice(0, 7)].filter(Boolean).join(" · ");
}
