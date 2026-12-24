"use client";

import { useEffect, useRef } from "react";
import { startSnow } from "@/components/season/snow";
import { Lights } from "@/components/season/ChristmasArt";

/** Weihnachten: Winterhimmel, Lichterkette und Schnee. Alles liegt über oder unter dem Inhalt und fängt keine Klicks ab. */
export default function Christmas() {
  const sky = useRef<HTMLCanvasElement>(null);
  const caps = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let stop = () => {};
    const start = () => {
      stop();
      if (sky.current && caps.current) stop = startSnow(sky.current, caps.current, reduced.matches);
    };
    start();
    reduced.addEventListener("change", start);
    return () => {
      reduced.removeEventListener("change", start);
      stop();
    };
  }, []);

  return (
    <div aria-hidden="true" className="season-layer" data-testid="season-christmas">
      <div className="xmas-sky" />
      <div className="xmas-lights-bar"><Lights /></div>
      <div ref={caps} className="snow-caps" data-testid="snow-caps" />
      <canvas ref={sky} className="snow-sky" data-testid="snow-sky" />
    </div>
  );
}
