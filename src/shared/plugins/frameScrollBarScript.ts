import {
  BAR_FADES_MS,
  BAR_LIT_ATTRIBUTE,
  BAR_STAYS_MS,
  BARS_TAKE_ROOM_ATTRIBUTE,
} from "../scrollBars";

/**
 * Trusted bridge code that marks a frame's root while its scroll bars take
 * room, and shows a floating bar while its list is scrolled or pointed at, as
 * the window does for its own (`followScrollBars`, ../scrollBars.ts), so a
 * card's or a panel's page draws the shared bar from its first paint and
 * follows a mouse plugged in, or a new theme, while it is open. A phone's
 * bars take no room and its themes float none, so its pages never carry the
 * mark. A page whose host scrolls it tells the host of a pointer moving over
 * it (`pointed`), since the window hears none of those moves.
 */
export const FRAME_SCROLL_BAR_SCRIPT = `
  (function () {
    var root = document.documentElement;
    var probe = document.createElement("div");
    probe.setAttribute("aria-hidden", "true");
    probe.style.cssText = "all:initial;position:fixed;inset-block-start:0;inset-inline-start:0;visibility:hidden;pointer-events:none;contain:strict;width:50px;height:50px";
    var scroller = document.createElement("div");
    scroller.style.cssText = "width:50px;height:50px;overflow:scroll";
    var room = document.createElement("div");
    room.style.cssText = "height:calc(100% - var(--bar-floats, 0) * 1px)";
    scroller.appendChild(room);
    probe.attachShadow({ mode: "closed" }).appendChild(scroller);
    root.appendChild(probe);
    var floats = false;
    function read() {
      if (!scroller.offsetWidth) return;
      floats = getComputedStyle(root).getPropertyValue("--bar-floats").trim() === "1";
      var takes = floats || scroller.offsetWidth > scroller.clientWidth;
      if (takes !== root.hasAttribute("${BARS_TAKE_ROOM_ATTRIBUTE}")) root.toggleAttribute("${BARS_TAKE_ROOM_ATTRIBUTE}", takes);
    }
    read();
    new ResizeObserver(read).observe(room);

    var lit = new Map();
    function put(list) {
      lit.delete(list);
      list.removeAttribute("${BAR_LIT_ATTRIBUTE}");
    }
    function leave(list) {
      var shown = lit.get(list);
      if (!shown) return;
      if (!floats || matchMedia("(prefers-reduced-motion: reduce)").matches) return put(list);
      shown.fade = list.animate({ "--bar-shown": ["1", "0"] }, ${BAR_FADES_MS});
      shown.fade.onfinish = function () { put(list); };
    }
    function light(list) {
      var shown = lit.get(list);
      if (shown) {
        clearTimeout(shown.leaves);
        if (shown.fade) shown.fade.cancel();
      }
      lit.set(list, { leaves: setTimeout(leave, ${BAR_STAYS_MS}, list) });
      if (!shown) list.setAttribute("${BAR_LIT_ATTRIBUTE}", "");
    }
    function lightList(list) {
      if (list !== root && list !== document.body) return light(list);
      light(root);
      if (document.body) light(document.body);
    }
    addEventListener("scroll", function (event) {
      if (!floats) return;
      if (event.target === document) lightList(root);
      else if (event.target instanceof Element) lightList(event.target);
    }, { capture: true, passive: true });
    var looked = 0;
    addEventListener("pointermove", function (event) {
      if (!floats || event.timeStamp - looked < 150) return;
      looked = event.timeStamp;
      for (var at = event.target; at instanceof Element; at = at.parentElement) {
        if (at.scrollHeight <= at.clientHeight && at.scrollWidth <= at.clientWidth) continue;
        var style = getComputedStyle(at);
        if (at !== root && !/auto|scroll/.test(style.overflowX + style.overflowY)) continue;
        return lightList(at);
      }
      post({ type: "pointed" });
    }, { capture: true, passive: true });
  })();`;
