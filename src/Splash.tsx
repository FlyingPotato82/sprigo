import { useEffect, useState } from "react";
import { MASCOT } from "./mascot";

/** Minimum time the splash stays on screen, so a fast boot does not flash it; then the fade-out lasts FADE_MS. */
const MIN_MS = 400;
const FADE_MS = 200;

/** Boot splash gate: visible while loading, at least MIN_MS, and until the fade-out finishes. */
export function useSplash(ready: boolean) {
  const [minElapsed, setMinElapsed] = useState(false);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const h = setTimeout(() => setMinElapsed(true), MIN_MS);
    return () => clearTimeout(h);
  }, []);
  useEffect(() => {
    if (!ready) { setGone(false); return; } // ready again (e.g. re-boot): the splash must fade out once more
    if (!minElapsed) return;
    const h = setTimeout(() => setGone(true), FADE_MS);
    return () => clearTimeout(h);
  }, [ready, minElapsed]);
  return { show: !ready || !gone, out: ready && minElapsed };
}

export function Splash({ out }: { out: boolean }) {
  return (
    <div className={`splash${out ? " out" : ""}`}>
      <img className="splash-mascot" src={MASCOT.base} alt="" aria-hidden="true" width={160} height={160} />
      <div className="splash-word" aria-hidden="true">Sprigo</div>
    </div>
  );
}
