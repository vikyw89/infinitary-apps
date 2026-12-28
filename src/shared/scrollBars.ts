/** On a document's root while a scroll bar takes room (`design/tokens/scrollbars.css`): the system's does, or the theme's floats. */
export const BARS_TAKE_ROOM_ATTRIBUTE = "data-bars-take-room";
/** On a scroller whose floating bar shows. */
export const BAR_LIT_ATTRIBUTE = "data-bar-lit";
/** Dispatched on a frame's element, bubbling, as the pointer moves over its page outside every list the page scrolls. */
export const PAGE_POINTED_EVENT = "inf-page-pointed";
/** How long a floating bar stays after the last scroll or pointing, and how long it takes to go, in ms. */
export const BAR_STAYS_MS = 1000;
export const BAR_FADES_MS = 400;

/**
 * Marks a document's root while its scroll bars take room, and follows a
 * change while the page is open: a Mac's bars start taking room when a mouse
 * is plugged in, or when its person chooses to always show them, and no
 * media query says so. A bar in a shadow root is the measure, since no rule
 * of the page reaches it: neither the shared bar nor an author's own.
 *
 * A theme whose bar floats (`--bar-floats`) marks the root whatever the
 * system's bars do, and its bar shows on a list only while it is scrolled or
 * pointed at. The property reaches into the shadow root, so the measure's
 * content changes size with it and a new theme is heard the same way.
 *
 * Call before the first paint. A frame's bridge does the same in its own
 * words (`./plugins/frameScrollBarScript.ts`).
 */
export function followScrollBars(): void {
  const root = document.documentElement;
  const probe = document.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText =
    "all:initial;position:fixed;inset-block-start:0;inset-inline-start:0;visibility:hidden;pointer-events:none;contain:strict;width:50px;height:50px";
  const scroller = document.createElement("div");
  scroller.style.cssText = "width:50px;height:50px;overflow:scroll";
  const room = document.createElement("div");
  room.style.cssText = "height:calc(100% - var(--bar-floats, 0) * 1px)";
  scroller.append(room);
  probe.attachShadow({ mode: "closed" }).append(scroller);
  root.append(probe);
  let floats = false;
  const read = () => {
    // No box: the page is in a frame drawn nowhere, which says nothing of the bars.
    if (!scroller.offsetWidth) return;
    floats = getComputedStyle(root).getPropertyValue("--bar-floats").trim() === "1";
    root.toggleAttribute(
      BARS_TAKE_ROOM_ATTRIBUTE,
      floats || scroller.offsetWidth > scroller.clientWidth,
    );
  };
  read();
  // The content's box changes with the bars; the scroller's own never does.
  new ResizeObserver(read).observe(room);

  const lit = new Map<Element, { leaves: number; fade?: Animation }>();
  const put = (list: Element) => {
    lit.delete(list);
    list.removeAttribute(BAR_LIT_ATTRIBUTE);
  };
  const leave = (list: Element) => {
    const shown = lit.get(list);
    if (!shown) return;
    if (!floats || matchMedia("(prefers-reduced-motion: reduce)").matches) return put(list);
    shown.fade = list.animate({ "--bar-shown": ["1", "0"] }, BAR_FADES_MS);
    shown.fade.onfinish = () => put(list);
  };
  const light = (list: Element) => {
    const shown = lit.get(list);
    clearTimeout(shown?.leaves);
    shown?.fade?.cancel();
    lit.set(list, { leaves: window.setTimeout(leave, BAR_STAYS_MS, list) });
    if (!shown) list.setAttribute(BAR_LIT_ATTRIBUTE, "");
  };
  // The page's own bar takes its style from the body where the body has one, else from the root.
  const lightList = (list: Element) => {
    if (list !== root && list !== document.body) return light(list);
    light(root);
    light(document.body);
  };
  addEventListener(
    "scroll",
    (event) => {
      if (!floats) return;
      const from = event.target;
      if (from === document) lightList(root);
      else if (from instanceof Element) lightList(from);
    },
    { capture: true, passive: true },
  );
  const lightAround = (target: EventTarget | null) => {
    for (let at = target; at instanceof Element; at = at.parentElement) {
      if (at.scrollHeight <= at.clientHeight && at.scrollWidth <= at.clientWidth) continue;
      const { overflowX, overflowY } = getComputedStyle(at);
      if (at !== root && !/auto|scroll/.test(overflowX + overflowY)) continue;
      return lightList(at);
    }
  };
  let looked = 0;
  addEventListener(
    "pointermove",
    (event) => {
      // Finding the list reads layout, so a moving pointer looks a few times a second.
      if (!floats || event.timeStamp - looked < 150) return;
      looked = event.timeStamp;
      lightAround(event.target);
    },
    { capture: true, passive: true },
  );
  // A card's or panel's page keeps the moves over it to itself, and says so when none of its own lists is under them.
  addEventListener(PAGE_POINTED_EVENT, (event) => {
    if (floats) lightAround(event.target);
  });
}
