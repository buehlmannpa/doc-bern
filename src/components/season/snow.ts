// Schnee: Flocken fallen auf einer Zeichenfläche über dem Inhalt. Ein Teil davon landet auf den Kacheln (.glass-card)
// und bleibt dort liegen. Die Schneedecken sind eigene kleine Zeichenflächen in einer Ebene, die mit der Seite scrollt.
// So bleiben die Kacheln selbst unverändert, und beim Scrollen ruckelt nichts.

const STEP = 3; // Breite einer Schnee-Spalte in Pixel
const RADIUS = 20; // Eckenradius der Kacheln
const ABOVE = 20; // Platz über der Kachelkante
const BELOW = 28; // Platz unter der Kachelkante (runde Ecken, überhängender Schnee)
const FRAME_MS = 1000 / 28;

type Cap = {
  el: Element;
  canvas: HTMLCanvasElement;
  w: number;
  x: number; // Position in der Seite (nicht im Fenster)
  y: number;
  h: Float32Array; // aktuelle Schneehöhe pro Spalte
  max: Float32Array; // Höhe, bis zu der sie wächst
  drip: Float32Array; // wie weit der Schnee über die Kante hängt
  dirty: boolean;
  drawn: number; // Zeitpunkt der letzten Zeichnung
};
type Flake = { x: number; y: number; r: number; v: number; phase: number; sway: number; lands: boolean; alpha: number };
type Crumb = { x: number; y: number; vx: number; vy: number; r: number; life: number };

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Abstand der runden Kachelkante von der Oberkante an der Stelle x */
const edge = (x: number, w: number) => {
  const d = Math.max(0, Math.min(x, w - x));
  return d >= RADIUS ? 0 : RADIUS - Math.sqrt(RADIUS * RADIUS - (RADIUS - d) ** 2);
};
/** Weiche, zufällige Wellen zwischen 0 und 1 */
function waves(n: number): Float32Array {
  const p = [rand(0, 7), rand(0, 7), rand(0, 7)];
  const f = [rand(0.012, 0.02), rand(0.04, 0.06), rand(0.11, 0.15)];
  return Float32Array.from({ length: n }, (_, i) => {
    const x = i * STEP;
    return 0.5 + 0.28 * Math.sin(x * f[0] + p[0]) + 0.15 * Math.sin(x * f[1] + p[1]) + 0.07 * Math.sin(x * f[2] + p[2]);
  });
}

/** Startet den Schnee und gibt eine Funktion zum Beenden zurück. `still` = keine Bewegung, nur liegender Schnee. */
export function startSnow(sky: HTMLCanvasElement, layer: HTMLElement, still: boolean): () => void {
  const ctx = sky.getContext("2d");
  const main = document.querySelector("main");
  if (!ctx || !main) return () => {};
  const root = document.documentElement;
  const isDark = () => root.getAttribute("data-theme") === "dark";
  const caps = new Map<Element, Cap>();
  let flakes: Flake[] = [];
  let crumbs: Crumb[] = [];
  let area = { x: 0, y: 0, w: 0, h: 0 };
  let sprite = makeSprite();

  function makeSprite(): HTMLCanvasElement {
    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    if (isDark()) {
      grad.addColorStop(0, "rgba(255,255,255,1)");
      grad.addColorStop(0.45, "rgba(240,246,255,.9)");
      grad.addColorStop(1, "rgba(220,232,255,0)");
    } else {
      // Heller Hintergrund: weiche, leicht blaue Flocken, weisse wären nicht zu sehen
      grad.addColorStop(0, "rgba(168,196,230,.95)");
      grad.addColorStop(0.4, "rgba(176,202,233,.8)");
      grad.addColorStop(1, "rgba(190,212,238,0)");
    }
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
    return c;
  }

  /* ───────── Schneedecken ───────── */

  function shape(cap: Cap, w: number, fill: number) {
    const n = Math.max(2, Math.ceil(w / STEP) + 1);
    const a = waves(n);
    const b = waves(n);
    const peak = w > 500 ? 16 : 14;
    cap.w = w;
    cap.max = Float32Array.from(a, (v, i) => {
      const d = Math.min(i * STEP, w - i * STEP);
      return peak * (0.5 + 0.5 * v) * smooth(3, 34, d);
    });
    cap.drip = Float32Array.from(b, (v) => 1.5 + 6 * v * v);
    cap.h = cap.max.map((m) => m * fill);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cap.canvas.width = Math.ceil(w * dpr);
    cap.canvas.height = (ABOVE + BELOW) * dpr;
    cap.canvas.style.width = `${w}px`;
    cap.canvas.style.height = `${ABOVE + BELOW}px`;
    cap.dirty = true;
  }

  function drawCap(cap: Cap) {
    const g = cap.canvas.getContext("2d");
    if (!g) return;
    const dpr = cap.canvas.width / cap.w;
    const { h, w, max, drip } = cap;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, ABOVE + BELOW);
    g.beginPath();
    let sum = 0;
    for (let i = 0; i < h.length; i++) {
      const x = Math.min(i * STEP, w);
      g.lineTo(x, ABOVE + edge(x, w) - h[i]);
      sum += h[i];
    }
    for (let i = h.length - 1; i >= 0; i--) {
      const x = Math.min(i * STEP, w);
      const part = max[i] > 0.2 ? Math.min(1, h[i] / (max[i] * 0.6)) : 0;
      g.lineTo(x, ABOVE + edge(x, w) + drip[i] * part * smooth(3, 26, Math.min(x, w - x)));
    }
    g.closePath();
    const dark = isDark();
    const grad = g.createLinearGradient(0, ABOVE - 13, 0, ABOVE + 7);
    grad.addColorStop(0, dark ? "#f7faff" : "#ffffff");
    grad.addColorStop(0.55, dark ? "#dfe8f6" : "#f3f8fe");
    grad.addColorStop(1, dark ? "#a9bbd6" : "#b4cce6");
    g.shadowColor = dark ? "rgba(0,0,0,.55)" : "rgba(58,92,142,.6)";
    g.shadowBlur = 3 * dpr;
    g.shadowOffsetY = 1 * dpr;
    g.fillStyle = grad;
    g.fill();
    g.shadowColor = "transparent";
    cap.canvas.dataset.depth = (sum / h.length).toFixed(2);
    cap.dirty = false;
    cap.drawn = performance.now();
  }

  /** Kacheln suchen: neue erhalten eine Schneedecke, verschwundene verlieren sie */
  function scan() {
    const found = new Set(main!.querySelectorAll(".glass-card"));
    for (const [el, cap] of caps) {
      if (found.has(el)) continue;
      cap.canvas.remove();
      sizes.unobserve(el);
      caps.delete(el);
    }
    for (const el of found) {
      if (caps.has(el) || caps.size >= 120) continue;
      const canvas = document.createElement("canvas");
      canvas.className = "snow-cap";
      layer.appendChild(canvas);
      caps.set(el, { el, canvas, w: 0, x: 0, y: 0, h: new Float32Array(), max: new Float32Array(), drip: new Float32Array(), dirty: false, drawn: 0 });
      sizes.observe(el);
    }
    place();
  }

  function place() {
    const rects = [...caps.values()].map((cap) => [cap, cap.el.getBoundingClientRect()] as const);
    for (const [cap, r] of rects) {
      const visible = r.width > 60 && r.height > 24;
      cap.canvas.style.display = visible ? "" : "none";
      if (!visible) {
        cap.w = 0;
        continue;
      }
      if (Math.abs(r.width - cap.w) > 0.5) shape(cap, r.width, still ? 0.85 : rand(0.45, 0.62));
      cap.x = r.left + window.scrollX;
      cap.y = r.top + window.scrollY;
      cap.canvas.style.transform = `translate(${cap.x}px, ${cap.y - ABOVE}px)`;
      if (cap.dirty) drawCap(cap);
    }
  }

  const sizes = new ResizeObserver(() => place());
  let queued = 0;
  const content = new MutationObserver(() => {
    if (!queued) queued = requestAnimationFrame(() => { queued = 0; scan(); });
  });
  const look = new MutationObserver(() => {
    sprite = makeSprite();
    for (const cap of caps.values()) if (cap.w) drawCap(cap);
  });
  sizes.observe(main);
  content.observe(main, { childList: true, subtree: true });
  look.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  scan();

  /* ───────── Flocken ───────── */

  function newFlake(anywhere: boolean): Flake {
    const near = Math.random() < 0.45;
    const r = near ? rand(2.6, 4.2) : rand(1.5, 2.5);
    return { x: rand(-20, area.w + 20), y: anywhere ? rand(0, area.h) : rand(-30, -5), r, v: 16 + r * rand(9, 13), phase: rand(0, 6.3), sway: rand(6, 16), lands: Math.random() < 0.65, alpha: near ? 0.95 : 0.7 };
  }

  // Die Flocken fallen nur zwischen Kopfzeile, Seitenleiste und unterer Navigation. Deren Milchglas-Effekt
  // müsste sonst für jedes Bild neu berechnet werden, das kostet auf dem Handy viel Akku.
  function resize() {
    const box = (sel: string) => {
      const r = document.querySelector(sel)?.getBoundingClientRect();
      return r && r.width && r.height ? r : null;
    };
    const left = Math.max(0, box("aside")?.right ?? 0);
    const top = Math.max(0, box("header")?.bottom ?? 0);
    const bottom = box("nav.fixed")?.top ?? window.innerHeight;
    area = { x: left, y: top, w: root.clientWidth - left, h: Math.max(0, bottom - top) };
    // Einfache Auflösung genügt: Die Flocken sind ohnehin weich gezeichnet, und es spart viel Rechenzeit
    sky.width = Math.ceil(area.w);
    sky.height = Math.ceil(area.h);
    Object.assign(sky.style, { left: `${left}px`, top: `${top}px`, width: `${area.w}px`, height: `${area.h}px` });
    const n = Math.round(Math.min(90, Math.max(26, (area.w * area.h) / 9000)));
    flakes = Array.from({ length: n }, (_, i) => flakes[i] ?? newFlake(true));
    place();
  }

  function settle(cap: Cap, i: number, amount: number) {
    for (let k = -4; k <= 4; k++) {
      const j = i + k;
      if (j >= 0 && j < cap.h.length) cap.h[j] = Math.min(cap.max[j], cap.h[j] + amount * Math.exp(-(k * k) / 6));
    }
    cap.dirty = true;
  }

  /** Beim Antippen einer Kachel rutscht ein Teil des Schnees herunter */
  function shake(e: PointerEvent) {
    const el = (e.target as Element | null)?.closest?.(".glass-card");
    const cap = el && caps.get(el);
    if (!cap || !cap.w) return;
    for (let k = 0; k < 16; k++) {
      const i = Math.floor(rand(4, cap.h.length - 4));
      if (!(cap.h[i] > 1.5)) continue;
      const x = i * STEP;
      crumbs.push({ x: cap.x - window.scrollX + x - area.x, y: cap.y - window.scrollY + edge(x, cap.w) - area.y, vx: rand(-14, 14), vy: rand(-12, 20), r: rand(1.8, 3.8), life: rand(0.5, 0.95) });
    }
    const w = waves(cap.h.length);
    cap.h = cap.h.map((v, i) => v * (0.2 + 0.45 * w[i]));
    drawCap(cap);
  }

  let frame = 0;
  let timer = 0;
  let last = 0;
  let lastCaps = 0;
  function tick(now: number) {
    // Pause zwischen den Bildern, statt den Browser bei jedem Bildaufbau zu wecken
    timer = window.setTimeout(() => { frame = requestAnimationFrame(tick); }, FRAME_MS - 12);
    const dt = Math.min(0.08, (now - last) / 1000);
    last = now;
    const g = ctx!;
    g.clearRect(0, 0, area.w, area.h);
    const ox = window.scrollX + area.x;
    const oy = window.scrollY + area.y;
    const inView = [...caps.values()].filter((c) => c.w && c.y - oy > -20 && c.y - oy < area.h + 20);
    const wind = Math.sin(now / 9000) * 7;

    for (let n = 0; n < flakes.length; n++) {
      const f = flakes[n];
      f.phase += dt;
      const before = f.y;
      f.x += (wind + Math.sin(f.phase) * f.sway) * dt;
      f.y += f.v * dt;
      if (f.lands) {
        for (const cap of inView) {
          const x = f.x + ox - cap.x;
          if (x < 6 || x > cap.w - 6) continue;
          const i = Math.round(x / STEP);
          const top = cap.y - oy + edge(x, cap.w) - cap.h[i];
          if (before <= top && f.y >= top) {
            settle(cap, i, f.r * 0.42);
            f.y = area.h + 99;
            break;
          }
        }
      }
      if (f.y > area.h + 8) {
        flakes[n] = newFlake(false);
        continue;
      }
      g.globalAlpha = f.alpha;
      g.drawImage(sprite, f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
    }

    crumbs = crumbs.filter((c) => (c.life -= dt) > 0);
    for (const c of crumbs) {
      c.vy += 420 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      g.globalAlpha = Math.min(1, c.life * 2.5);
      g.drawImage(sprite, c.x - c.r, c.y - c.r, c.r * 2, c.r * 2);
    }
    g.globalAlpha = 1;

    // Schneedecken der Reihe nach neu zeichnen, nie mehrere im selben Bild
    if (now - lastCaps > 160) {
      const cap = inView.filter((c) => c.dirty).sort((a, b) => a.drawn - b.drawn)[0];
      if (cap) {
        lastCaps = now;
        drawCap(cap);
      }
    }
  }

  const pause = () => {
    window.clearTimeout(timer);
    cancelAnimationFrame(frame);
  };
  const onVisibility = () => {
    pause();
    if (!document.hidden) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  };
  resize();
  window.addEventListener("resize", resize);
  if (!still) {
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("pointerdown", shake, { passive: true });
    onVisibility();
  }

  return () => {
    pause();
    cancelAnimationFrame(queued);
    sizes.disconnect();
    content.disconnect();
    look.disconnect();
    window.removeEventListener("resize", resize);
    document.removeEventListener("visibilitychange", onVisibility);
    document.removeEventListener("pointerdown", shake);
    layer.replaceChildren();
    ctx.clearRect(0, 0, sky.width, sky.height);
  };
}
