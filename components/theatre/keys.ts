// Arrow keys move through Theatre as the TV's remote does.
export type Box = { left: number; top: number; right: number; bottom: number };
export type Way = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";

/** Which of `boxes` the arrow goes to from `from`, or -1. Sideways stays on the same line; up and down take the nearest line first. */
export function nearest(from: Box, boxes: Box[], way: Way): number {
  const sideways = way === "ArrowLeft" || way === "ArrowRight";
  const midX = (from.left + from.right) / 2, midY = (from.top + from.bottom) / 2;
  let best = -1, least = Infinity;
  boxes.forEach((b, i) => {
    const gap = way === "ArrowLeft" ? from.left - b.right : way === "ArrowRight" ? b.left - from.right : way === "ArrowUp" ? from.top - b.bottom : b.top - from.bottom;
    if (gap < -4) return;
    if (sideways && (b.top >= from.bottom || b.bottom <= from.top)) return;
    const off = sideways ? Math.abs((b.top + b.bottom) / 2 - midY) : Math.abs((b.left + b.right) / 2 - midX);
    const score = gap * (sideways ? 1 : 1000) + off;
    if (score < least) [best, least] = [i, score];
  });
  return best;
}

const stops = (root: Element) => [...root.querySelectorAll<HTMLElement>("button:not([disabled]), input, a[href], [tabindex=\"0\"]")].filter((e) => e.tabIndex >= 0 && e.offsetParent !== null);
let last: HTMLElement | null = null;

/** Moves the focus for an arrow key. A dialog keeps it inside; the menu and the page beside it are entered at their own place. */
export function moveFocus(root: HTMLElement, way: Way): boolean {
  const dialogs = root.querySelectorAll<HTMLElement>("[data-dialog]");
  const dialog = dialogs[dialogs.length - 1];
  const now = document.activeElement as HTMLElement | null;
  const menu = dialog ? null : root.querySelector<HTMLElement>("[data-menu]");
  const inMenu = !!now && !!menu?.contains(now);
  const all = stops(dialog ?? (inMenu ? menu! : root)).filter((e) => dialog || inMenu || !menu?.contains(e));
  let to: HTMLElement | undefined;
  if (!now || now === root || !(dialog ?? root).contains(now)) to = all[0];
  else if (inMenu && way === "ArrowRight") to = last?.isConnected ? last : stops(root).find((e) => !menu!.contains(e));
  else {
    const others = all.filter((e) => e !== now);
    to = others[nearest(now.getBoundingClientRect(), others.map((e) => e.getBoundingClientRect()), way)];
    if (!to && way === "ArrowLeft" && menu && !inMenu) to = menu.querySelector<HTMLElement>("[aria-current]") ?? undefined;
  }
  if (!to) return false;
  if (now && !inMenu && menu?.contains(to)) last = now;
  to.focus({ preventScroll: true });
  to.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  return true;
}

/** While the picture is held the film runs this fast, either way. */
export const HOLD_SPEED = 2;
/** Where a film held backwards for `heldMs` is. Browsers can't play backwards, so the player jumps there again and again. */
export const heldBackTo = (fromMs: number, heldMs: number) => Math.max(fromMs - heldMs * HOLD_SPEED, 0);
