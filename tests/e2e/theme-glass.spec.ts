import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { appPathsFor } from "../../src/core/paths";
import { CardStore } from "../../src/core/storage/cardStore";
import { openDatabase } from "../../src/core/storage/db";
import { SettingsStore } from "../../src/core/storage/settingsStore";
import { GROUP_ASK } from "../../src/panels/now/words";
import { formatList } from "../../src/shared/i18n/format";
import * as m from "../../src/shared/i18n/messages.generated";
import { panelCommandId } from "../../src/shared/keyboard";
import { scratchDir } from "../helpers/scratchDirs";
import { panelBody } from "./frames";
import { launchApp } from "./launch";
import { resizeWindow } from "./layout";
import { SPAWN_PROMPT_MARKER } from "./mockProvider";
import { windowShot } from "./pictures";
import { promptInput } from "./prompt";
import { expandDock, nowFrame } from "./rails";
import { HELD_CREW_PROMPT_MARKER, heldCrewReport } from "./scenarios/heldCrewReport";
import { settingRow } from "./settings";
import { cardScroller, showCard, shownEntry } from "./stack";
import { runFromSearch } from "./windowKeys";

/**
 * The approved plan for a glass theme in the trans flag's colors: soft light
 * behind the window that drifts while crew work, cards and panels of clear
 * glass over it, one stripe over a card as it arrives, and a pink bar with no
 * rail that shows while a list scrolls. A computer set to less motion or less
 * transparency gets a still or a solid window.
 * Data: the plan's own colors and values, one card and one panel of the
 * person's. No network.
 */
const TITLE = "Harbor survey: what the soundings say";
const PINK = [245, 169, 184] as const;

function seedHarbor(...waiting: (readonly [id: string, title: string])[]): string {
  const userDataDir = scratchDir("infinitary-theme-glass-");
  const panel = join(appPathsFor(userDataDir).personalWorkspaceDir, "news");
  mkdirSync(panel, { recursive: true });
  writeFileSync(
    join(panel, "manifest.json"),
    JSON.stringify({
      title: "news",
      placement: { x: "right", y: "top" },
      presence: { always: true },
    }),
  );
  writeFileSync(
    join(panel, "panel.tsx"),
    `export default function Panel() {
  return <div data-news="" style={{ height: 140, overflowY: "auto" }}>{Array.from({ length: 24 }, (_, i) => <p key={i}>{"Harbor headline " + (i + 1)}</p>)}</div>;
}
`,
  );
  const db = openDatabase(userDataDir);
  try {
    const cards = new CardStore(db);
    for (const [id, title] of [["card-glass", TITLE], ...waiting] as const)
      cards.upsert({
        id,
        author: "crewmate",
        meta: "crewmate",
        priority: 30,
        title,
        body: Array.from(
          { length: 24 },
          (_, i) => `<p>${i + 1}. The boat read the channel.</p>`,
        ).join(""),
        status: "ready",
        createdAt: Date.now(),
        actions: [],
      });
    const settings = new SettingsStore(db);
    settings.setOwnList({
      ...settings.getOwnList(),
      themes: [
        {
          id: "own-trans-glass",
          name: "Trans glass",
          colors: {
            background: "#15172b",
            text: "#f3f1fa",
            accent: "#5bcefa",
            hot: "#f5a9b8",
            danger: "#ff6b6b",
            captain: "#f7c9d3",
          },
          look: {
            corners: 22,
            glass: 30,
            light: 60,
            motion: "working",
            scrollBar: { width: 4, color: "#f5a9b8", floating: true },
          },
        },
        {
          id: "own-glass-day",
          name: "Glass day",
          colors: {
            background: "#f3f1fb",
            text: "#1d1b33",
            accent: "#1786bd",
            hot: "#cf5f7d",
            danger: "#c62f2f",
            captain: "#a8506a",
          },
          look: { glass: 30, light: 60 },
        },
      ],
    });
    settings.setAppearance({
      ...settings.getAppearance(),
      theme: "dark",
      colorTheme: "own-trans-glass",
    });
  } finally {
    db.close();
  }
  return userDataDir;
}

/** Whether the light moves: its layers' places, read some frames apart. */
const drifts = (page: Page) =>
  page.evaluate(async () => {
    const places = () =>
      [...document.querySelectorAll("[data-theme-light] > span")].map(
        (layer) => getComputedStyle(layer).transform,
      );
    const before = places();
    for (let i = 0; i < 12; i++) await new Promise(requestAnimationFrame);
    const after = places();
    if (before.length !== 3) throw new Error(`The light has ${before.length} layers`);
    return before.some((place, layer) => place !== after[layer]);
  });

/** How solid a surface is painted, 0 clear to 1. */
const solidity = (surface: Locator) =>
  surface.evaluate((el) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No canvas to read the color with");
    context.fillStyle = getComputedStyle(el).backgroundColor;
    context.fillRect(0, 0, 1, 1);
    return (context.getImageData(0, 0, 1, 1).data[3] ?? 0) / 255;
  });

/** Whether the bar shows: its own pink, in the strip at a scroller's right edge. */
async function barShows(page: Page, scroller: Locator): Promise<boolean> {
  const box = await scroller.boundingBox();
  if (!box) throw new Error("The scroller has no box");
  const clip = { x: box.x + box.width - 12, y: box.y, width: 12, height: box.height };
  const png = (await page.screenshot({ clip, scale: "css" })).toString("base64");
  return page.evaluate(
    async ([data, pink]) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("No canvas to read the picture with");
      context.drawImage(image, 0, 0);
      const { data: pixels } = context.getImageData(0, 0, image.width, image.height);
      for (let at = 0; at < pixels.length; at += 4)
        if (pink.every((part, i) => Math.abs(part - (pixels[at + i] ?? 0)) < 12)) return true;
      return false;
    },
    [png, PINK] as const,
  );
}

const putAside = (page: Page, aside: boolean, card = "card-glass") =>
  page.evaluate(([id, down]) => window.infinitary.cards.minimize(id, down), [card, aside] as const);

/** Reads every stripe pass begun from now on, by the kind of frame it crosses. */
async function countStripes(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { stripes: seen });
    new MutationObserver((changes) => {
      for (const { addedNodes } of changes)
        for (const node of addedNodes)
          if (node instanceof HTMLElement && node.dataset.themeStripe)
            seen.push(node.dataset.themeStripe);
    }).observe(document.body, { childList: true, subtree: true });
  });
  return () => page.evaluate(() => (window as unknown as { stripes: string[] }).stripes);
}

test("a glass theme's light drifts while crew work, its bar shows while scrolling, and less motion or transparency stills it", async () => {
  const { app, page, close } = await launchApp({
    userDataDir: seedHarbor(),
    withMockProvider: true,
    scenarios: [heldCrewReport],
  });
  try {
    await resizeWindow(app, page, { width: 1440, height: 900 });
    await showCard(page, TITLE);
    const news = panelBody(page, "news").locator("[data-news]");
    await expect(news.locator("p").last()).toBeAttached({ timeout: 30_000 });
    const card = page.locator('[data-stage-entry="shown"] [data-card-surface]');
    const panel = page.locator('[data-side-panel="news"]');
    const stripes = await countStripes(page);

    for (const [name, surface] of [
      ["card", card],
      ["panel", panel],
    ] as const) {
      expect(await solidity(surface), name).toBeGreaterThan(0.4);
      expect(await solidity(surface), name).toBeLessThan(0.95);
    }

    // The bar: nothing at rest, pink while its list scrolls, and gone again.
    for (const scroller of [cardScroller(page), news]) {
      await page.mouse.move(720, 20);
      await expect.poll(() => barShows(page, scroller)).toBe(false);
      await scroller.evaluate((el) => el.scrollBy(0, 40));
      await expect.poll(() => barShows(page, scroller)).toBe(true);
      await expect.poll(() => barShows(page, scroller)).toBe(false);
    }
    // Pointing at a card's words shows its bar too, though the page under the pointer is its own.
    const words = await cardScroller(page).boundingBox();
    if (!words) throw new Error("The card's words have no box");
    await page.mouse.move(words.x + words.width / 2, words.y + words.height / 2);
    await expect.poll(() => barShows(page, cardScroller(page))).toBe(true);
    await expect.poll(() => barShows(page, cardScroller(page))).toBe(false);
    await page.mouse.move(words.x + words.width / 2, words.y + words.height / 2 + 20);
    await expect.poll(() => barShows(page, cardScroller(page))).toBe(true);
    await page.mouse.move(720, 20);

    // The light: still with nobody at work, drifting once someone is, still again under a card.
    await putAside(page, true);
    await expect(card).toBeHidden();
    expect(await drifts(page)).toBe(false);
    await promptInput(page).fill(
      `${SPAWN_PROMPT_MARKER} Harbor lights: ${HELD_CREW_PROMPT_MARKER}`,
    );
    await promptInput(page).press("Enter");
    await expect.poll(() => drifts(page), { timeout: 20_000 }).toBe(true);

    // A crew name stands on the light, so it has glass of its own.
    const crewName = page.locator("[data-crew-model-name]:visible").first();
    await expect.poll(() => solidity(crewName)).toBeGreaterThan(0.4);

    // A menu floats over a panel's words, so it is solid where the panel is glass.
    await expandDock(page, "now");
    await runFromSearch(app, page, panelCommandId("now", GROUP_ASK));
    const menu = nowFrame(page).locator('[role="menu"]');
    await expect(menu).toBeVisible();
    expect(await solidity(menu)).toBe(1);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);

    expect(await stripes()).not.toContain("card");
    await putAside(page, false);
    await expect(card).toBeVisible();
    await expect.poll(() => drifts(page)).toBe(false);
    await expect.poll(stripes).toContain("card");
    await expect(page.locator("[data-theme-stripe]")).toHaveCount(0);

    // Folding a panel away plays nothing; opening it plays one pass.
    await putAside(page, true);
    await expect.poll(() => drifts(page)).toBe(true);
    const fold = panel.locator("button[aria-expanded]").first();
    const panelPasses = async () => (await stripes()).filter((kind) => kind === "panel").length;
    const before = await panelPasses();
    await fold.click();
    await expect(fold).toHaveAttribute("aria-expanded", "false");
    expect(await panelPasses()).toBe(before);
    await fold.click();
    await expect.poll(panelPasses).toBe(before + 1);

    // Less motion: the light stops and nothing crosses a panel that opens.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect.poll(() => drifts(page)).toBe(false);
    const passes = (await stripes()).length;
    await fold.click();
    await fold.click();
    await expect(fold).toHaveAttribute("aria-expanded", "true");
    expect(await stripes()).toHaveLength(passes);
    await page.emulateMedia({ reducedMotion: null });

    // Less transparency: solid panes and no light behind them.
    const cdp = await page.context().newCDPSession(page);
    const transparency = (value: string) =>
      cdp.send("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-reduced-transparency", value }],
      });
    await transparency("reduce");
    const light = page.locator("[data-theme-light]");
    await expect(light).toBeHidden();
    await expect.poll(() => solidity(panel)).toBe(1);
    await transparency("");
    await expect.poll(() => solidity(panel)).toBeLessThan(0.95);

    // Settings stands on the same light, still, and names what the theme sets.
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("tab", { name: "Appearance", exact: true }).click();
    await expect(settingRow(page, "theme").locator("[data-theme-look]")).toHaveText(
      m.settingsAppearanceThemeLook({
        values: formatList([
          m.settingsAppearanceThemeLookCorners(),
          m.settingsAppearanceThemeLookScrollBar(),
          m.settingsAppearanceThemeLookGlass(),
          m.settingsAppearanceThemeLookLight(),
          m.settingsAppearanceThemeLookMotion(),
        ]),
      }),
    );
    await expect.poll(() => drifts(page)).toBe(false);

    // Dark has none of it.
    await settingRow(page, "theme").locator('[data-theme-tile="dark"]').click();
    await expect(light).toHaveCount(0);
  } finally {
    await close();
  }
});

/**
 * The color most of a place shows, as `r,g,b`: its ground, whatever words
 * stand on it.
 */
async function ground(page: Page, place: Locator): Promise<string> {
  const box = await place.boundingBox();
  if (!box) throw new Error("The place has no box");
  const path = test.info().outputPath("ground.png");
  await windowShot(page, path);
  const args = { data: readFileSync(path).toString("base64"), box };
  return page.evaluate(async ({ data, box }) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No canvas to read the picture with");
    context.drawImage(image, 0, 0);
    const scale = image.width / window.innerWidth;
    const { data: pixels } = context.getImageData(
      box.x * scale,
      box.y * scale,
      box.width * scale,
      box.height * scale,
    );
    const seen = new Map<string, number>();
    for (let at = 0; at < pixels.length; at += 4) {
      const color = pixels.slice(at, at + 3).join(",");
      seen.set(color, (seen.get(color) ?? 0) + 1);
    }
    return [...seen].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
  }, args);
}

// The bug the release picture showed: with a card up, going between a dark and a light glass
// theme left the card's page on Chromium's own opaque backing, a white or black block on the glass.
test("a card already open stays on glass as the window changes themes", async () => {
  const { app, page, close } = await launchApp({
    userDataDir: seedHarbor(["card-next", "Second chart"]),
    withMockProvider: true,
  });
  try {
    await resizeWindow(app, page, { width: 1440, height: 900 });
    await showCard(page, TITLE);
    for (const [theme, colorTheme] of [
      ["light", "own-glass-day"],
      ["dark", "own-trans-glass"],
      ["light", "catppuccin-latte"],
      ["light", "own-glass-day"],
    ] as const) {
      await page.evaluate(
        async (worn) =>
          window.infinitary.settings.setAppearance({
            ...(await window.infinitary.settings.getAppearance()),
            ...worn,
          }),
        { theme, colorTheme },
      );
      await expect(page.locator("body")).toHaveAttribute("data-color-theme", colorTheme);
      // The backing shows a moment into the switch and then stays, so the read is of a picture at rest.
      let last = "";
      let same = 0;
      await expect
        .poll(
          async () => {
            const now = await ground(page, cardScroller(page));
            same = now === last ? same + 1 : 0;
            last = now;
            return same >= 4;
          },
          // Five pictures, any of which a busy computer may take seconds over.
          { intervals: [300], timeout: 20_000 },
        )
        .toBe(true);
      // A solid theme's page stands on its card's own white.
      if (colorTheme.startsWith("own-"))
        expect(last, colorTheme).not.toMatch(/^(255,255,255|18,18,18)$/);
    }
  } finally {
    await close();
  }
});

test("a card plays the stripe as it arrives, and not when it is paged back to", async () => {
  const next = "card-next";
  const { page, close } = await launchApp({
    userDataDir: seedHarbor([next, "Second chart"]),
    withMockProvider: true,
  });
  try {
    await showCard(page, TITLE);
    await putAside(page, true, next);
    await putAside(page, true);
    await expect(shownEntry(page)).toHaveCount(0);
    const stripes = await countStripes(page);
    await putAside(page, false);
    await expect.poll(stripes).toEqual(["card"]);
    await putAside(page, false, next);
    const shows = (id: string) =>
      expect(shownEntry(page)).toHaveAttribute("data-stage-entry-id", id);
    await page.getByRole("button", { name: "Next card", exact: true }).click();
    await shows(next);
    await expect.poll(stripes).toEqual(["card", "card"]);
    await page.getByRole("button", { name: "Previous card", exact: true }).click();
    await shows("card-glass");
    // The last pass has gone, so one begun by the way back would have been counted.
    await expect(page.locator("[data-theme-stripe]")).toHaveCount(0);
    expect(await stripes()).toEqual(["card", "card"]);
  } finally {
    await close();
  }
});
