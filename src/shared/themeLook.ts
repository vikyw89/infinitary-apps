// A theme's look (docs/themes.md, "A theme's look"): eight optional values
// beside a person's own six colors - corners, lines, glow, quiet text, the
// scroll bar, glass, light and motion. Each left out keeps what the app draws without it. The
// stylesheets read them as custom properties with today's value as the
// fallback, so a window or frame no look reaches draws as it always has.

import { z } from "zod";

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/** A card's corner with no look (`--radius-l`), which every other corner is drawn in proportion to. */
export const CARD_CORNER = 16;
/** The strength of lines with no look. */
export const LINES_TODAY = 40;

export const themeLookSchema = z.strictObject({
  corners: z
    .number()
    .min(0)
    .max(24)
    .optional()
    .describe("px at a card, 0 square to 24; smaller corners follow in proportion; 16 is usual"),
  lines: z
    .number()
    .min(0)
    .max(100)
    .optional()
    .describe("strength of borders and dividers, 0 none to 100 strongest; 40 is usual"),
  glow: z
    .number()
    .min(0)
    .max(100)
    .optional()
    .describe("light around the message box and the first mate, 0 none to 100, the usual"),
  quietText: z
    .union([z.literal("text"), hexColor])
    .optional()
    .describe('card paragraphs and other secondary words: #rrggbb, or "text", as bright as text'),
  scrollBar: z
    .strictObject({
      width: z.number().min(2).max(12).optional().describe("px, 3 is usual"),
      color: hexColor.optional().describe("#rrggbb"),
      floating: z
        .literal(true)
        .optional()
        .describe(
          "a rounded bar with no rail, shown while scrolling or pointing and faded after, on every computer; left out, the bar stays in sight where the system shows scroll bars",
        ),
    })
    .optional()
    .describe("the scroll bar's width and color, where the system shows scroll bars"),
  glass: z
    .number()
    .min(0)
    .max(60)
    .optional()
    .describe(
      "how clear cards, side panels and the message box are, 0 solid to 60 clearest; lowered where words would be hard to read",
    ),
  light: z
    .number()
    .min(0)
    .max(80)
    .optional()
    .describe(
      "strength of the soft light behind everything, in accent, hot and white, 0 none to 80; use it with glass",
    ),
  motion: z
    .enum(["never", "working", "always"])
    .optional()
    .describe(
      "when that light drifts on Home: never, working (while crew work, the usual) or always",
    ),
});
export type ThemeLook = z.infer<typeof themeLookSchema>;

/** What each value sets, in the order Settings and the first mate's line name them. */
export const LOOK_VALUES = [
  "corners",
  "lines",
  "glow",
  "quietText",
  "scrollBar",
  "glass",
  "light",
  "motion",
] as const satisfies readonly (keyof ThemeLook)[];

/** The look with only what it sets, its colors in lower case; undefined when it sets nothing. */
export function settledLook(look: ThemeLook | undefined): ThemeLook | undefined {
  if (!look) return undefined;
  const { corners, lines, glow, quietText, scrollBar, glass, light, motion } = look;
  const bar = {
    ...(scrollBar?.width === undefined ? {} : { width: scrollBar.width }),
    ...(scrollBar?.color === undefined ? {} : { color: scrollBar.color.toLowerCase() }),
    ...(scrollBar?.floating === undefined ? {} : { floating: scrollBar.floating }),
  };
  const settled: ThemeLook = {
    ...(corners === undefined ? {} : { corners }),
    ...(lines === undefined ? {} : { lines }),
    ...(glow === undefined ? {} : { glow }),
    ...(quietText === undefined ? {} : { quietText: quietText.toLowerCase() }),
    ...(Object.keys(bar).length > 0 ? { scrollBar: bar } : {}),
    ...(glass === undefined ? {} : { glass }),
    ...(light === undefined ? {} : { light }),
    ...(motion === undefined ? {} : { motion }),
  };
  return Object.keys(settled).length > 0 ? settled : undefined;
}

/**
 * The properties only a look sets, each read as `var(--name, <today's value>)`.
 * Every theme rule clears them first, so a frame born in a look is put back
 * by whichever rule reaches it next.
 */
export const LOOK_INPUTS = [
  "--corners",
  "--corners-pill",
  "--edge-light",
  "--halo",
  "--field-line",
  "--focus-line",
  "--bar-width",
  "--bar-color",
  "--bar-color-hover",
  "--bar-floats",
  "--bar-rest",
  "--glass-fill",
  "--glass-shine",
  "--glass-edge",
  "--pane",
  "--pane-raised-2",
  "--pane-raised-3",
  "--light-accent",
  "--light-hot",
  "--light-white",
  "--wash-least",
] as const;

/** Looks kept apart from their themes, by theme id: an older build reads the themes strictly, and never meets these. */
export const themeLooksSchema = z.record(z.string(), themeLookSchema);
export type ThemeLooks = z.infer<typeof themeLooksSchema>;

/**
 * The look's later values, kept apart from the looks in turn: a build that
 * knows only the first five reads those strictly, and one value it lacks
 * would cost it every theme's look.
 */
export const themeGlassSchema = z.strictObject({
  scrollBar: themeLookSchema.shape.scrollBar.unwrap().pick({ floating: true }).optional(),
  glass: themeLookSchema.shape.glass,
  light: themeLookSchema.shape.light,
  motion: themeLookSchema.shape.motion,
});
export type ThemeGlass = z.infer<typeof themeGlassSchema>;
export const themeGlassesSchema = z.record(z.string(), themeGlassSchema);
export type ThemeGlasses = z.infer<typeof themeGlassesSchema>;

/** A look as builds with only its first five values read it, and its later values; each undefined when it sets none. */
export function splitLook(asked: ThemeLook | undefined): {
  look: ThemeLook | undefined;
  glass: ThemeGlass | undefined;
} {
  const { glass, light, motion, scrollBar, ...rest } = asked ?? {};
  const { floating, ...bar } = scrollBar ?? {};
  return {
    look: settledLook({ ...rest, scrollBar: bar }),
    glass: settledLook({ glass, light, motion, scrollBar: { floating } }) as ThemeGlass | undefined,
  };
}

type Themed = { readonly id: string; readonly look?: ThemeLook | undefined };

/** Themes as every build reads them, with their looks and the looks' later values beside them. */
export function splitLooks<T extends Themed>(
  themes: readonly T[],
): { themes: Omit<T, "look">[]; looks: ThemeLooks; glasses: ThemeGlasses } {
  const looks: ThemeLooks = {};
  const glasses: ThemeGlasses = {};
  const plain = themes.map(({ look: asked, ...theme }) => {
    const { look, glass } = splitLook(asked);
    if (look) looks[theme.id] = look;
    if (glass) glasses[theme.id] = glass;
    return theme;
  });
  return { themes: plain, looks, glasses };
}

/** Themes with what is kept for them; a look whose theme an older build removed reads as nothing. */
export function joinLooks<T extends Themed>(
  themes: readonly T[],
  looks: ThemeLooks,
  glasses: ThemeGlasses = {},
): T[] {
  return themes.map((theme) => {
    const look = Object.hasOwn(looks, theme.id) ? looks[theme.id] : undefined;
    const glass = Object.hasOwn(glasses, theme.id) ? glasses[theme.id] : undefined;
    const whole = settledLook({
      ...look,
      ...glass,
      scrollBar: { ...look?.scrollBar, ...glass?.scrollBar },
    });
    return whole ? { ...theme, look: whole } : theme;
  });
}

/** Themes for a reader that knows only a look's first five values. */
export function withoutGlass<T extends Themed>(themes: readonly T[]): T[] {
  return themes.map(({ look: asked, ...theme }) => {
    const { look } = splitLook(asked);
    return (look ? { ...theme, look } : theme) as T;
  });
}
