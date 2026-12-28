import { savedOwnThemeSchema } from "@shared/ownColorThemes";
import { appearanceSchema } from "@shared/preferences";
import { settledLook, type ThemeLook, themeLookSchema } from "@shared/themeLook";
import { expect, it } from "vitest";
import { pickFrom, seededRandom } from "../../../tests/helpers/seededRandom";
import { randomLook, randomSeed } from "../../../tests/helpers/themeLooks";
import { lookFor } from "../connection/cardCompatibility";
import { unreadLook } from "../connection/viewHello";
import { openInMemoryDatabase } from "./db";
import { SettingsStore } from "./settingsStore";

// Rules (the approved plan for a theme's look; docs/themes.md, "A theme's look"):
// 1. Own themes saved with any looks read back exactly as they were saved.
// 2. The row an older version reads holds each theme as its colors alone, and the looks' row only
//    the five values the versions from `theme-looks` until `theme-glass` read.
// 3. A view from before looks is answered every own theme as its colors alone, and one with them whole;
//    one from before `theme-glass` gets each look without glass, light, motion and a floating bar.
// Each case is a list of one to four themes of any six colors, each with any look or none, saved
// over the list of the case before it, so a look left behind by an earlier list would show.
const SEED = 0x186_06;
const CASES = 400;

const olderTheme = savedOwnThemeSchema.omit({ look: true });
const olderLook = themeLookSchema.omit({ glass: true, light: true, motion: true }).extend({
  scrollBar: themeLookSchema.shape.scrollBar.unwrap().omit({ floating: true }).optional(),
});

/** A look as those versions wrote it: a bar that only floats was no bar, and a look left empty no look. */
function fiveValues(look: ThemeLook | undefined): ThemeLook | undefined {
  const five = structuredClone(look ?? {});
  delete five.glass;
  delete five.light;
  delete five.motion;
  delete five.scrollBar?.floating;
  if (Object.keys(five.scrollBar ?? {}).length === 0) delete five.scrollBar;
  return Object.keys(five).length > 0 ? five : undefined;
}

it(`keeps each own theme's look apart and gives it back, over ${CASES} seeded lists`, () => {
  const next = seededRandom(SEED);
  const db = openInMemoryDatabase();
  const settings = new SettingsStore(db);
  const row = (key: string) =>
    (
      db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as
        | { value: string }
        | undefined
    )?.value;
  const before = unreadLook({ changes: ["own-color-themes", "shared-own-list"] } as never);
  const since = unreadLook({
    changes: ["own-color-themes", "shared-own-list", "theme-looks", "theme-glass"],
  } as never);
  const between = unreadLook({
    changes: ["own-color-themes", "shared-own-list", "theme-looks"],
  } as never);
  let looks = 0;
  for (let i = 0; i < CASES; i++) {
    const themes = pickFrom(next, [["a"], ["a", "b"], ["b", "c"], ["a", "b", "c", "d"]]).map(
      (name) => {
        const look = next() < 0.7 ? settledLook(randomLook(next)) : undefined;
        if (look) looks += 1;
        return { id: `own-${name}`, name, colors: randomSeed(next), ...(look ? { look } : {}) };
      },
    );
    const plain = themes.map(({ id, name, colors }) => ({ id, name, colors }));
    const five = themes.map(({ look, ...theme }) => {
      const kept = fiveValues(look);
      return kept ? { ...theme, look: kept } : theme;
    });
    settings.setOwnList({ themes });
    const again = new SettingsStore(db);
    expect(again.getOwnList().themes, `case ${i}`).toEqual(themes);
    expect(again.getAppearance().ownColorThemes, `case ${i}`).toEqual(themes);

    const saved = JSON.parse(row("own-color-themes") as string) as { themes: unknown[] };
    expect(
      saved.themes.map((theme) => olderTheme.parse(theme)),
      `case ${i}`,
    ).toEqual(plain);

    const looksRow = row("own-theme-looks");
    const savedLooks = looksRow ? (JSON.parse(looksRow) as { looks: object }).looks : {};
    for (const look of Object.values(savedLooks)) olderLook.parse(look);

    const list = again.getOwnList();
    const appearance = again.getAppearance();
    expect(lookFor("inf:settings:own-list:get", list, before), `case ${i}`).toEqual({
      ...list,
      themes: plain,
    });
    expect(lookFor("inf:settings:own-list:get", list, since), `case ${i}`).toEqual(list);
    expect(lookFor("inf:settings:own-list:get", list, between), `case ${i}`).toEqual({
      ...list,
      themes: five,
    });
    expect(
      appearanceSchema.parse(lookFor("inf:settings:appearance:get", appearance, before))
        .ownColorThemes,
      `case ${i}`,
    ).toEqual(plain);
  }
  // Most lists carry a look, so the rules are tried on one, not skipped.
  expect(looks).toBeGreaterThan(CASES);
  settings.setOwnList({ themes: [] });
  expect(row("own-theme-looks")).toBeUndefined();
  expect(row("own-theme-glass")).toBeUndefined();
});
