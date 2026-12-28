import { describe, expect, it } from "vitest";
import { pickFrom, seededRandom } from "../../tests/helpers/seededRandom";
import { randomLook, randomSeed } from "../../tests/helpers/themeLooks";
import { contrast, shippedTokens, workOutTheme } from "./colorThemes";

// Rule (docs/themes.md, "Words on the accent"): words on an accent-filled
// control read at least 4.5:1 against its fill, and a primary button under the
// pointer fills with --accent-hover. So for any six colors a person can save
// as a theme, whenever --on-accent reads at least 4.5:1 on the resting
// --accent, it reads at least 4.5:1 on --accent-hover too.
// Each case is six seeded colors: any #rrggbb, an edge of the range (black,
// white, greys, the Light/Dark boundary near 0.6 lightness), or a built-in
// theme's own color, so the backgrounds cover both bases and the words on the
// accent come out as the theme's background, white and Dark's void.

const SEED = 0x14872;
const CASES = 3000;
const FLOOR = 4.5;

describe("words on a hovered accent fill, in any theme", () => {
  it(`hold 4.5:1 wherever they hold it at rest, over ${CASES} seeded themes`, () => {
    const next = seededRandom(SEED);
    let held = 0;
    for (let i = 0; i < CASES; i++) {
      const seed = randomSeed(next);
      const t = workOutTheme(seed).tokens;
      const words = t["--on-accent"] as string;
      if (contrast(words, t["--accent"] as string) < FLOOR) continue;
      held += 1;
      expect(
        contrast(words, t["--accent-hover"] as string),
        JSON.stringify(seed),
      ).toBeGreaterThanOrEqual(FLOOR);
    }
    // Most seeded themes reach the floor at rest, so the rule is tried on them, not skipped.
    expect(held).toBeGreaterThan(CASES / 2);
  });
});

// Rule (the approved plan for a theme's look; docs/themes.md, "A theme's look"): whatever look
// a theme the app accepts asks for, quiet text it sets reads at least 4.5:1 and a scroll bar
// color it sets at least 3:1 on every surface, at rest and under the pointer; and once a look
// sets lines or lowers the glow, field outlines and the focus ring read at least 3:1 there too.
const LOOK_SEED = 0x1a606;
const SURFACES = ["--bg-0", "--bg-1", "--bg-2", "--bg-3"];

/** The least contrast of a line on the surfaces, a see-through one as it lands on each. */
function leastOnSurfaces(color: string, tokens: Record<string, string>): number {
  const [r, g, b, alpha] = color.startsWith("#")
    ? [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16)).concat(1)
    : (color.match(/[\d.]+/g) ?? []).map(Number);
  return Math.min(
    ...SURFACES.map((name) => {
      const ground = tokens[name] as string;
      const drawn = [r, g, b].map((value, i) => {
        const under = Number.parseInt(ground.slice(1 + i * 2, 3 + i * 2), 16);
        return Math.round((value as number) * (alpha as number) + under * (1 - (alpha as number)));
      });
      return contrast(
        `#${drawn.map((value) => value.toString(16).padStart(2, "0")).join("")}`,
        ground,
      );
    }),
  );
}

describe("a theme's look, in any theme", () => {
  it(`keeps quiet text, the bar and outlines readable, over ${CASES} seeded themes and looks`, () => {
    const next = seededRandom(LOOK_SEED);
    const tried = { quietText: 0, bar: 0, outlines: 0 };
    for (let i = 0; i < CASES; i++) {
      const seed = randomSeed(next);
      const look = randomLook(next);
      const worked = workOutTheme(seed, look);
      if (worked.faults.length > 0) continue;
      const drawn = { ...worked.tokens, ...worked.look };
      const least = (color: string | undefined) => leastOnSurfaces(color as string, drawn);
      const at = JSON.stringify({ seed, look });
      if (look.quietText !== undefined) {
        tried.quietText += 1;
        expect(least(drawn["--fg-2"]), `quiet text ${at}`).toBeGreaterThanOrEqual(4.5);
      }
      if (look.scrollBar?.color !== undefined) {
        tried.bar += 1;
        expect(least(drawn["--bar-color"]), `bar ${at}`).toBeGreaterThanOrEqual(3);
        expect(
          least(drawn["--bar-color-hover"]),
          `bar under the pointer ${at}`,
        ).toBeGreaterThanOrEqual(3);
      }
      if (look.lines !== undefined || (look.glow !== undefined && look.glow < 100)) {
        tried.outlines += 1;
        expect(
          least(drawn["--field-line"] ?? drawn["--line-1"]),
          `field ${at}`,
        ).toBeGreaterThanOrEqual(3);
        expect(
          least(drawn["--focus-line"] ?? drawn["--line-2"]),
          `focus ${at}`,
        ).toBeGreaterThanOrEqual(3);
      }
    }
    // Enough accepted themes set each value that the rule is tried on them, not skipped.
    for (const [value, count] of Object.entries(tried))
      expect(count, value).toBeGreaterThan(CASES / 20);
  });

  // The approved plan for the glass theme: on glass of any clearness over light of any strength,
  // text reads at least 7:1, quiet text 4.5:1 and marks, faint words and the bar 3:1, wherever the
  // light has drifted to and whatever mid-toned desktop shows through the window; on a panel's
  // raised boxes every word a person reads keeps 4.5:1. A mid-toned background no color reads that
  // well on, solid or not, gets white or black, the best there is.
  it(`keeps every word on glass readable wherever the light is, over ${CASES} seeded themes`, () => {
    const next = seededRandom(0x1a7);
    const parts = (color: string) =>
      color.startsWith("#")
        ? [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16)).concat(1)
        : (color.match(/[\d.]+/g) ?? []).map(Number);
    const lay = (color: string, share: number, ground: number[]) => {
      const [r, g, b, alpha = 1] = parts(color);
      const k = alpha * share;
      return [r, g, b].map((value, i) => (value as number) * k + (ground[i] as number) * (1 - k));
    };
    const hex = (color: number[]) =>
      `#${color.map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`;
    let tried = 0;
    for (let i = 0; i < CASES; i++) {
      const look = { ...randomLook(next), glass: Math.floor(next() * 61) };
      const seed = randomSeed(next);
      const worked = workOutTheme(seed, look);
      const drawn = { ...worked.tokens, ...worked.look };
      const at = (name: string) => drawn[name] as string;
      if (worked.faults.length > 0 || !drawn["--glass-fill"]) continue;
      tried += 1;
      // Behind the pane: the window's color, whole or its least share over a mid grey, then each light at a random strength up to its own.
      const wash = Number.parseFloat(at("--wash-least")) / 100;
      for (const share of [1, wash]) {
        let behind = lay(at("--bg-0"), share, [128, 128, 128]);
        for (const light of ["--light-accent", "--light-hot", "--light-white"])
          if (drawn[light]) behind = lay(at(light), pickFrom(next, [0, 1, next()]), behind);
        const pane = lay(at("--glass-fill"), 1, behind);
        const where = JSON.stringify({ seed, look, pane: hex(pane) });
        const on = (name: string) => contrast(at(name), hex(pane));
        // A drawn color is a whole number a channel, which can move a ratio by a few hundredths.
        const near = 0.1;
        const floor = (least: number, ground = hex(pane)) =>
          Math.min(least, contrast(worked.base === "dark" ? "#ffffff" : "#000000", ground)) - near;
        expect(on("--fg-1"), `text ${where}`).toBeGreaterThanOrEqual(floor(7));
        expect(on("--fg-2"), `quiet ${where}`).toBeGreaterThanOrEqual(floor(4.5));
        for (const mark of ["--fg-3", "--accent", "--hot", "--danger", "--captain"])
          expect(on(mark), `${mark} ${where}`).toBeGreaterThanOrEqual(floor(3));
        if (drawn["--bar-color"])
          expect(on("--bar-color"), `bar ${where}`).toBeGreaterThanOrEqual(floor(3));
        for (const box of ["--pane-raised-2", "--pane-raised-3"]) {
          const raised = hex(lay(at(box), 1, pane));
          for (const words of ["--fg-1", "--fg-2"])
            expect(
              contrast(at(words), raised),
              `${words} on ${box} ${where}`,
            ).toBeGreaterThanOrEqual(floor(4.5));
        }
      }
    }
    expect(tried).toBeGreaterThan(CASES / 10);
  });

  // Dark and Light are drawn by the app's own sheets; a look on their colors holds the same floors.
  it("holds them on Dark's and Light's own colors, at no lines and no glow", () => {
    for (const base of ["dark", "light"] as const) {
      const shipped = shippedTokens(base);
      const at = (name: string) => shipped[name] as string;
      const seed = {
        background: at("--bg-0"),
        text: at("--fg-1"),
        accent: at("--accent"),
        hot: at("--hot"),
        danger: at("--danger"),
        captain: at("--captain"),
      };
      const { tokens, look } = workOutTheme(seed, { lines: 0, glow: 0, quietText: at("--bg-2") });
      const drawn = { ...tokens, ...look };
      expect(leastOnSurfaces(drawn["--fg-2"] as string, drawn), base).toBeGreaterThanOrEqual(4.5);
      for (const line of ["--field-line", "--focus-line"])
        expect(leastOnSurfaces(drawn[line] as string, drawn), base).toBeGreaterThanOrEqual(3);
    }
  });
});
