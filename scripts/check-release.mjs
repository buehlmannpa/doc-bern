// Läuft bei jedem Pull Request nach main: Ein Release braucht eine höhere Version als Prod und ein Datum.
// Aufruf: node scripts/check-release.mjs <releases.json von main>   (Datei fehlt oder ist leer = erster Release mit Versionen)
import { existsSync, readFileSync } from "node:fs";

const FILE = "src/lib/releases.json";
const [next] = JSON.parse(readFileSync(FILE, "utf8"));
const before = process.argv[2];
const text = before && existsSync(before) ? readFileSync(before, "utf8").trim() : "";
const live = text ? JSON.parse(text)[0].version : "1.0.0";

const higher = (a, b) => {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i] > y[i];
};

const problems = [];
if (!higher(next.version, live)) problems.push(`Version ${next.version} ist nicht höher als die Version auf Prod (${live}).`);
if (!next.date) problems.push(`Version ${next.version} hat noch kein Datum.`);
if (problems.length) {
  console.error([...problems, `Bitte den obersten Eintrag in ${FILE} anpassen.`].join("\n"));
  process.exit(1);
}
console.log(`Release ${live} -> ${next.version} (${next.date})`);
