import { useEffect, useRef } from "react";
import { crewOrbit, workingCrew } from "../character/crew/crewSignal";
import { figuresSeen, onFiguresSeenChange } from "../character/motion";
import { onReducedMotionChange, prefersReducedMotion } from "../character/reducedMotion";
import { useWornLook } from "./colorTheme";
import "./themeLight.css";

/** Each layer's drift and the seconds one round takes; no two share a period, so the light never repeats itself in sight. */
const DRIFTS = [
  { layer: "accent", seconds: 22, by: ["9%, 5%", "-6%, 7%"] },
  { layer: "hot", seconds: 27, by: ["-10%, 4%", "7%, -5%"] },
  { layer: "white", seconds: 31, by: ["8%, -6%", "-8%, 5%"] },
] as const;

/** How much of the way to its new pace the drift goes in a second, so it starts and settles like something heavy. */
const EASE_PER_SECOND = 2.2;
const STILL = 0.02;
/**
 * The drift moves in steps of its own, not on every frame: light this soft
 * goes a few px a step, which the eye reads as smooth, and a playing
 * animation costs three times as much, since each frame redraws the window.
 */
const STEPS_PER_SECOND = 10;
/** A step after a sleep or a stall moves the light no further than this, in ms. */
const LONGEST_STEP = 250;

/**
 * The light behind everything a theme's look asks for (docs/themes.md, "A
 * theme's light"): drawn on Home and Settings alike, and moving only on
 * Home, in sight, with no card up, as the look's `motion` says. Wherever it
 * stops it stays, so nothing jumps when it goes on.
 */
export function ThemeLight({ home }: { home: boolean }) {
  const look = useWornLook();
  const lit = (look?.light ?? 0) > 0;
  const motion = look?.motion ?? "working";
  const root = useRef<HTMLDivElement>(null);
  const drifts = useRef<Animation[]>([]);

  useEffect(() => {
    if (!lit || !root.current) return;
    const layers = [...root.current.children];
    drifts.current = DRIFTS.flatMap(({ seconds, by }, index) => {
      const drift = layers[index]?.animate(
        ["0, 0", ...by, "0, 0"].map((at) => ({
          transform: `translate(${at})`,
          easing: "ease-in-out",
        })),
        { duration: seconds * 1000, iterations: Number.POSITIVE_INFINITY },
      );
      drift?.pause();
      return drift ?? [];
    });
    return () => {
      for (const drift of drifts.current) drift.cancel();
      drifts.current = [];
    };
  }, [lit]);

  useEffect(() => {
    if (!lit || !home || motion === "never") return;
    let rate = 0;
    let last = 0;
    let timer: ReturnType<typeof setInterval> | undefined;
    const seen = () => figuresSeen(true) && !prefersReducedMotion();
    const wanted = () => (motion === "always" || workingCrew() > 0 ? 1 : 0);
    const stop = () => {
      clearInterval(timer);
      timer = undefined;
      rate = 0;
      root.current?.removeAttribute("data-drifts");
    };
    const step = () => {
      const now = performance.now();
      const passed = Math.min(now - last, LONGEST_STEP);
      last = now;
      const want = wanted();
      rate += (want - rate) * Math.min(1, (passed / 1000) * EASE_PER_SECOND);
      if (Math.abs(want - rate) <= STILL) rate = want;
      if (rate === 0) return stop();
      for (const drift of drifts.current)
        drift.currentTime = Number(drift.currentTime) + passed * rate;
    };
    const follow = () => {
      if (!seen()) return stop();
      if (timer !== undefined || wanted() === 0) return;
      last = performance.now();
      root.current?.setAttribute("data-drifts", "");
      timer = setInterval(step, 1000 / STEPS_PER_SECOND);
    };
    const unbind = [
      onFiguresSeenChange(true, follow),
      onReducedMotionChange(follow),
      crewOrbit().subscribe(follow),
    ];
    follow();
    return () => {
      for (const off of unbind) off();
      stop();
    };
  }, [lit, home, motion]);

  if (!lit) return null;
  return (
    <div ref={root} data-theme-light="" aria-hidden="true">
      {DRIFTS.map(({ layer }) => (
        <span key={layer} data-light={layer} />
      ))}
    </div>
  );
}
