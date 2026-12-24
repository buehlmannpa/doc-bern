// Weihnachtliche Zeichnungen (reines SVG, keine fremden Dateien)

/** Tannenzweig als Pfad: Stiel mit Nadeln auf beiden Seiten */
function fir(x: number, y: number, deg: number, len: number, needle: number, bend = 0): string {
  let d = "";
  let a = (deg * Math.PI) / 180;
  let px = x;
  let py = y;
  const n = Math.round(len / 3);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const l = needle * (1 - 0.65 * t) * (0.86 + 0.14 * Math.sin(i * 2.4));
    for (const s of [-1, 1]) {
      const na = a + s * (0.95 - 0.25 * t);
      d += `M${px.toFixed(1)} ${py.toFixed(1)}l${(Math.cos(na) * l).toFixed(1)} ${(Math.sin(na) * l).toFixed(1)}`;
    }
    a += (bend * Math.PI) / 180 / n;
    px += Math.cos(a) * 3;
    py += Math.sin(a) * 3;
  }
  return d;
}

const BACK = fir(0, 4, 34, 66, 13, -8) + fir(4, 0, 9, 108, 13, 5) + fir(0, 6, 72, 62, 12, 6);
const FRONT = fir(0, 0, 20, 88, 12, -10) + fir(0, 2, 52, 60, 11, 4) + fir(0, 0, 3, 74, 10, 3) + fir(0, 0, 86, 46, 10, -3);

// Bewegtes ist immer ein eigenes Element (nicht Teil eines grossen SVG). Nur so übernimmt die Grafikeinheit die
// Animation. Innerhalb eines SVG müsste der Browser für jedes Bild neu zeichnen, das kostet auf dem Handy Akku.

function Bauble({ x, y, r, color, dark, delay }: { x: number; y: number; r: number; color: string; dark: string; delay: string }) {
  const w = 2 * r + 4;
  const h = 2 * r + 14;
  const id = `b${color.slice(1)}`;
  return (
    <svg className="xmas-bauble" viewBox={`0 0 ${w} ${h}`} style={{ left: `${((x - w / 2) / 130) * 100}%`, top: `${((y - r - 12) / 92) * 100}%`, width: `${(w / 130) * 100}%`, animationDelay: delay }}>
      <defs>
        <radialGradient id={id} cx=".35" cy=".3" r=".8">
          <stop offset="0" stopColor="#fff" stopOpacity=".9" />
          <stop offset=".22" stopColor={color} />
          <stop offset="1" stopColor={dark} />
        </radialGradient>
      </defs>
      <path d={`M${w / 2} 0V12`} stroke="#c9a24a" strokeWidth=".9" />
      <rect x={w / 2 - 2} y="9.6" width="4" height="3.4" rx=".8" fill="#d9b25a" />
      <circle cx={w / 2} cy={12 + r} r={r} fill={`url(#${id})`} />
    </svg>
  );
}

function FirCorner({ right = false }: { right?: boolean }) {
  return (
    <span className={`xmas-corner ${right ? "xmas-corner-right" : ""}`}>
      <svg viewBox="0 0 130 92">
        <path d={BACK} stroke="#1d5638" strokeWidth="1.7" strokeLinecap="round" fill="none" />
        <path d={FRONT} stroke="#2f8153" strokeWidth="1.5" strokeLinecap="round" fill="none" />
        <g fill="#d3111f"><circle cx="34" cy="17" r="2.6" /><circle cx="39.5" cy="19.5" r="2.6" /><circle cx="35.5" cy="22.5" r="2.6" /></g>
      </svg>
      <Bauble x={62} y={43} r={8} color="#e30613" dark="#7d030b" delay="0s" />
      <Bauble x={25} y={62} r={7} color="#e9b949" dark="#96661a" delay="-1.4s" />
      <Bauble x={93} y={31} r={5.5} color="#f1d07a" dark="#a87a27" delay="-2.3s" />
    </span>
  );
}

/** Tannenzweige mit Kugeln in den oberen Ecken der Begrüssungs-Kachel (an den runden Ecken abgeschnitten) */
export function FirCorners() {
  return (
    <span className="season-only xmas-corners" aria-hidden="true">
      <FirCorner />
      <FirCorner right />
    </span>
  );
}

const BULBS = [
  { t: 0.1, c: "#ffc845" }, { t: 0.3, c: "#ff4a4f" }, { t: 0.5, c: "#ffc845" }, { t: 0.7, c: "#3fbf78" }, { t: 0.9, c: "#ffc845" },
];
const TILE = 112;

const COLORS = ["#ffc845", "#ff4a4f", "#3fbf78"];
const bulbs = (tiles: number) =>
  Array.from({ length: tiles * BULBS.length }, (_, n) => {
    const i = Math.floor(n / BULBS.length);
    const b = BULBS[n % BULBS.length];
    return { x: (i + b.t) * TILE, y: 34 * b.t * (1 - b.t), c: b.c, group: (i * 5 + n) % 3 };
  });

/** Lichterkette, so breit wie nötig (der Rest wird abgeschnitten). Der Lichtschein funkelt in drei Gruppen. */
export function Lights({ tiles = 24 }: { tiles?: number }) {
  const size = { width: tiles * TILE, height: 30, viewBox: `0 0 ${tiles * TILE} 30` };
  const all = bulbs(tiles);
  return (
    <>
      {[0, 1, 2].map((g) => (
        <svg key={g} {...size} className={`xmas-lights xmas-glow xmas-glow-${g}`}>
          <defs>
            {COLORS.map((c) => (
              <radialGradient key={c} id={`g${g}${c.slice(1)}`}>
                <stop offset="0" stopColor={c} stopOpacity=".75" />
                <stop offset="1" stopColor={c} stopOpacity="0" />
              </radialGradient>
            ))}
          </defs>
          {all.filter((b) => b.group === g).map((b) => <circle key={b.x} cx={b.x} cy={b.y + 6.5} r="9" fill={`url(#g${g}${b.c.slice(1)})`} />)}
        </svg>
      ))}
      <svg {...size} className="xmas-lights">
        <path d={Array.from({ length: tiles }, (_, i) => `M${i * TILE} 0q${TILE / 2} 17 ${TILE} 0`).join("")} className="xmas-wire" fill="none" strokeWidth="1.3" />
        {all.map(({ x, y, c }) => (
          <g key={x} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
            <rect x="-1.5" y="-.6" width="3" height="3.4" rx=".8" className="xmas-socket" />
            <path d="M-1.7 2.6C-3.6 5-2.4 9.4 0 10.4C2.4 9.4 3.6 5 1.7 2.6Z" fill={c} />
          </g>
        ))}
      </svg>
    </>
  );
}

/* ───────── Winterlandschaft ───────── */

function House({ x, w, h, roof, lit }: { x: number; w: number; h: number; roof: number; lit: number[] }) {
  const y = 158 - h;
  return (
    <g>
      <path d={`M${x} 170V${y}L${x + w / 2} ${y - roof}L${x + w} ${y}V170Z`} className="xs-town" />
      <path d={`M${x - 2.5} ${y + 1.5}L${x + w / 2} ${y - roof - 2.5}L${x + w + 2.5} ${y + 1.5}L${x + w - 1} ${y + 2}L${x + w / 2} ${y - roof + 3}L${x + 1} ${y + 2}Z`} className="xs-snow" />
      {lit.map((i) => (
        <rect key={i} x={x + 5 + (i % 2) * (w - 15)} y={y + 6 + Math.floor(i / 2) * 11} width="5" height="6.5" rx=".7" className={i % 3 === 1 ? "xs-window-dim" : "xs-window"} />
      ))}
    </g>
  );
}

function Tree({ x, y, s, lights = false }: { x: number; y: number; s: number; lights?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <rect x="-2" y="-6" width="4" height="7" fill="#6a4a33" />
      <path d="M0-52L-9-36H-5L-14-21H-8L-18-5H18L8-21H14L5-36H9Z" className="xs-fir" />
      <path d="M0-52L-9-36Q-4-39 0-35Q4-39 9-36ZM-9.5-28L-14-21Q-8-24 -4-20Q2-24 6-20Q10-24 14-21L9.5-28Q4-24 0-28Q-5-24-9.5-28ZM-12-14.5L-18-5Q-11-9-6-4Q0-9 6-4Q12-9 18-5L12-14.5Q6-10 0-14.5Q-6-10-12-14.5Z" className="xs-snow" />
      {lights && (
        <>
          <path d="M0-59l1.8 4.2 4.5.4-3.4 3 1 4.4L0-49.3-3.9-47l1-4.4-3.4-3 4.5-.4Z" fill="#ffd35c" />
          {[[-4, -31, "#ffc845"], [4, -24, "#ff4a4f"], [-7, -17, "#ff4a4f"], [1, -16, "#ffc845"], [9, -11, "#ffc845"], [-11, -8, "#ffc845"]].map(([cx, cy, c], i) => (
            <circle key={i} cx={cx} cy={cy} r="1.9" fill={c as string} opacity={i % 2 ? 0.45 : 1} />
          ))}
        </>
      )}
    </g>
  );
}

function Rider() {
  return (
    <div className="xmas-ride">
      <svg viewBox="-34 -16 176 54">
        <defs>
          <linearGradient id="xs-beam"><stop offset="0" stopColor="#ffe7a0" stopOpacity=".75" /><stop offset="1" stopColor="#ffe7a0" stopOpacity="0" /></linearGradient>
        </defs>
        <path d="M52 12L140 0V36L52 16Z" fill="url(#xs-beam)" />
        {/* Christbaum hinten aufgebunden */}
        <g transform="translate(17 13) rotate(-82) scale(.62)">
          <path d="M0-52L-9-36H-5L-14-21H-8L-16-5H16L8-21H14L5-36H9Z" fill="#2c7a4c" />
          <path d="M-9-34H9M-12-20H12" stroke="#d9b25a" strokeWidth="1.6" />
        </g>
        {/* Räder */}
        {[13, 53].map((cx) => (
          <g key={cx}>
            <circle cx={cx} cy="27" r="8" fill="none" stroke="#1b1d22" strokeWidth="3.4" />
            <circle cx={cx} cy="27" r="4.6" fill="none" stroke="#9aa3ad" strokeWidth=".9" />
            <circle cx={cx} cy="27" r="1.5" fill="#9aa3ad" />
          </g>
        ))}
        {/* Motorrad */}
        <path d="M13 27L28 22" stroke="#4a4f57" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M53 27L46 11" stroke="#3b3f46" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M24 17H41L40 27Q32 30 26 26Z" fill="#33373e" />
        <path d="M27 29Q18 31 9 26" stroke="#aab2bb" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        <path d="M8 12.5Q17 12 25 16L23 19.5Q15 17 9 15.5Z" fill="#c40511" />
        <path d="M25 15.5Q29 9.5 38 10L47 9.5Q52 12.5 51 17L42 22L33 19Z" fill="#e30613" />
        <path d="M46 9.8L51.5 8L50.5 13Z" fill="#cfe2f5" opacity=".85" />
        <circle cx="51" cy="13.5" r="1.9" fill="#fff3c4" />
        {/* Person */}
        <path d="M24 14.5L33 17L30 25" stroke="#23262c" strokeWidth="4.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M24 14Q25 4 34 1.5" stroke="#2f343c" strokeWidth="6.5" fill="none" strokeLinecap="round" />
        <path d="M33 3.5L38 9.5L45 8.8" stroke="#2f343c" strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M31.5-1Q24 1 17-2.5" stroke="#e9b949" strokeWidth="2.6" fill="none" strokeLinecap="round" />
        <circle cx="36.5" cy="-4.5" r="5.2" fill="#f1f3f6" />
        <path d="M37.5-6.5H42V-3.2H38.5Z" fill="#2b3340" />
        <path d="M31.5-6.5Q32-13 38-10.5Q41-9.5 41.5-7.5Z" fill="#d3111f" />
        <path d="M33-11Q27-14 24.5-9.5Q29-11 32-7Z" fill="#d3111f" />
        <path d="M31-6.3L42-7.8" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="24.3" cy="-8.6" r="2.2" fill="#fff" />
      </svg>
    </div>
  );
}

const HOUSES = [
  { x: 398, w: 34, h: 26, roof: 17, lit: [0, 1] }, { x: 430, w: 30, h: 34, roof: 15, lit: [1, 2] }, { x: 458, w: 38, h: 28, roof: 19, lit: [0, 3] },
  { x: 494, w: 30, h: 38, roof: 15, lit: [0, 1, 3] }, { x: 522, w: 34, h: 30, roof: 17, lit: [1, 2] }, { x: 668, w: 34, h: 32, roof: 17, lit: [0, 1] },
  { x: 700, w: 30, h: 40, roof: 15, lit: [0, 3, 2] }, { x: 728, w: 38, h: 28, roof: 19, lit: [1] }, { x: 764, w: 32, h: 34, roof: 16, lit: [0, 2] }, { x: 794, w: 36, h: 25, roof: 17, lit: [0, 1] },
];

const view = { viewBox: "0 0 1200 210", preserveAspectRatio: "xMidYMax slice" } as const;

/** Bern im Schnee: Alpen, Altstadt mit Münster, verschneiter Hügel mit Tannen und Töff */
export function WinterScene() {
  return (
    <div className="season-only xmas-scene" aria-hidden="true" data-testid="xmas-scene">
      <svg {...view}>
        {/* Alpen */}
        <path d="M0 170L70 128L120 146L205 84L250 116L300 92L368 40L402 74L436 60L470 88L520 30L566 72L600 56L668 20L716 66L752 50L806 92L858 62L930 118L985 88L1060 138L1110 112L1200 160V210H0Z" className="xs-alps" />
        <path d="M205 84L183 100L200 98L212 108L222 98L232 103ZM368 40L340 62L356 60L366 74L378 60L392 68L400 73ZM520 30L488 66L504 60L516 78L530 58L546 68L556 63ZM668 20L632 41L650 42L660 62L676 44L692 58L702 52ZM752 50L733 58L748 60L758 70L768 63ZM858 62L834 77L850 76L862 88L872 76L884 82ZM985 88L963 101L980 100L992 110L1000 100Z" className="xs-snow" />
        {/* Altstadt mit Münster */}
        {HOUSES.map((h) => <House key={h.x} {...h} />)}
        <path d="M552 170V122L574 104L598 104V170ZM632 170V112L660 112L672 128V170Z" className="xs-town" />
        <path d="M550 123L574 102H598V106H575L553 125ZM632 110H661L674 128L671 129L659 114H632Z" className="xs-snow" />
        <path d="M596 170V78H634V170Z" className="xs-town" />
        <path d="M601 78V52H629V78ZM604 52L615 6L626 52ZM596 78V68L599 74 602 78ZM634 78V68L631 74 628 78Z" className="xs-town" />
        <path d="M594 79.5Q605 75 615 78Q626 75 636 79.5V81H594ZM600 53Q608 50 615 52Q623 50 630 53V54.5H600ZM615 6L611.5 20L615 17L618.5 21Z" className="xs-snow" />
        <path d="M605 100Q605 92 609 90Q613 92 613 100V116H605ZM617 100Q617 92 621 90Q625 92 625 100V116H617ZM607 60H612V71H607ZM618 60H623V71H618Z" className="xs-window" />
        <path d="M562 132Q562 127 565 126Q568 127 568 132V144H562ZM577 132Q577 127 580 126Q583 127 583 132V144H577ZM643 132Q643 127 646 126Q649 127 649 132V144H643Z" className="xs-window" />
        {/* Hügel */}
        <path d="M0 158Q180 132 370 153Q590 147 830 153Q1010 134 1200 148V210H0Z" className="xs-hill-back" />
        <Tree x={345} y={160} s={0.72} /><Tree x={372} y={164} s={0.95} /><Tree x={846} y={164} s={0.9} /><Tree x={872} y={160} s={0.68} />
        <Tree x={150} y={156} s={0.9} /><Tree x={186} y={157} s={0.7} /><Tree x={1010} y={160} s={0.95} /><Tree x={1050} y={157} s={0.7} />
        <path d="M0 184Q300 166 600 178T1200 176V210H0Z" className="xs-hill" />
      </svg>
      {/* Flackernde Fenster und Lichter am Christbaum */}
      <svg {...view} className="xmas-flicker">
        {HOUSES.flatMap(({ x, w, h, lit }) => lit.filter((i) => i % 3 === 1).map((i) => (
          <rect key={`${x}-${i}`} x={x + 5 + (i % 2) * (w - 15)} y={158 - h + 6 + Math.floor(i / 2) * 11} width="5" height="6.5" rx=".7" className="xs-window" />
        )))}
      </svg>
      <Rider />
      <svg {...view}>
        <path d="M0 197Q260 184 560 194T1200 190V210H0Z" className="xs-hill-front" />
        <Tree x={412} y={196} s={1.08} lights />
        <Tree x={790} y={197} s={0.86} /><Tree x={250} y={194} s={1} /><Tree x={940} y={196} s={1.05} />
      </svg>
    </div>
  );
}
