"use client";

import { useEffect, useState } from "react";

/**
 * First-load preloader: the Ensemble mark over a thin loading bar.
 * Rendered on the server so it covers the page from the first paint, then
 * fades out once the page has loaded (and has been shown long enough to read).
 */
const MIN_MS = 1400;

export default function Preloader() {
  const [phase, setPhase] = useState<"loading" | "done" | "gone">("loading");

  useEffect(() => {
    const start = performance.now();
    let t1: ReturnType<typeof setTimeout>;
    let t2: ReturnType<typeof setTimeout>;
    const finish = () => {
      t1 = setTimeout(() => {
        setPhase("done");
        t2 = setTimeout(() => setPhase("gone"), 500);
      }, Math.max(0, MIN_MS - (performance.now() - start)));
    };
    if (document.readyState === "complete") finish();
    else window.addEventListener("load", finish, { once: true });
    return () => {
      window.removeEventListener("load", finish);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  if (phase === "gone") return null;
  const done = phase === "done";

  return (
    <div
      role="status"
      aria-label="Loading"
      className={`fixed inset-0 z-[100] flex items-center justify-center bg-bg transition-opacity duration-300 ${done ? "pointer-events-none opacity-0 delay-200" : "opacity-100"}`}
    >
      <div className="flex w-[112px] flex-col items-center gap-6">
        <div className="ensemble-mark ensemble-float h-[36px] w-[70px] bg-ink" />
        <div className="h-px w-full overflow-hidden rounded-full bg-line">
          <div className={`h-full bg-ink ${done ? "w-full transition-[width] duration-200" : "ensemble-bar"}`} />
        </div>
      </div>
    </div>
  );
}
