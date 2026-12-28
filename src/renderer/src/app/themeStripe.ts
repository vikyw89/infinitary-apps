import { prefersReducedMotion } from "../character/reducedMotion";
import { wornLook } from "./colorTheme";
import "./themeLight.css";

/** The card is already coming in when the stripe starts across it. */
const DELAY = { card: 180, panel: 0 } as const;

/**
 * One pass of the theme's stripe over `frame`, a card or panel that has just
 * come in, under a theme with glass or light that moves. It is drawn over
 * the frame by the window, so no page inside ever holds it. `frame` must be
 * a containing block, or the pass would spread to the one around it.
 */
export function playThemeStripe(frame: HTMLElement, kind: keyof typeof DELAY): void {
  const look = wornLook();
  if (!look?.glass && !look?.light) return;
  if (look.motion === "never" || prefersReducedMotion()) return;
  frame.querySelector(":scope > [data-theme-stripe]")?.remove();
  const pass = document.createElement("div");
  pass.setAttribute("data-theme-stripe", kind);
  pass.setAttribute("aria-hidden", "true");
  const band = document.createElement("span");
  pass.append(band);
  frame.append(pass);
  const move = band.animate(
    [
      { transform: "translateX(-120%) skewX(-16deg)" },
      { transform: "translateX(210%) skewX(-16deg)" },
    ],
    {
      duration: 1100,
      delay: DELAY[kind],
      easing: "cubic-bezier(.4,.1,.3,1)",
      fill: "both",
    },
  );
  move.onfinish = () => pass.remove();
  move.oncancel = () => pass.remove();
}
