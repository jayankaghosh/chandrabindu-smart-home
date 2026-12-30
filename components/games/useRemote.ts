"use client";

import { useEffect, type RefObject } from "react";

/** `data-last` is for a button that is always there: focused only when an arrow key asks for it. */
const CAN = 'button:not(:disabled), a[href], [tabindex="0"]';

/** The arrow keys of a TV remote or keyboard move the focus to the nearest button that way. OK is an ordinary click. */
export function useRemote(root: RefObject<HTMLElement>, onBack: () => void, page: string) {
  useEffect(() => {
    const area = () => root.current?.querySelector<HTMLElement>("[data-modal]") ?? root.current;
    const all = () => [...(area()?.querySelectorAll<HTMLElement>(CAN) ?? [])];
    /** The button the focus was last put on from here. On any other, a person chose it: by mouse, touch or arrows. */
    let put: HTMLElement | null = null;
    const first = () => {
      put = area()?.querySelector<HTMLElement>("[data-first]:not(:disabled)") ?? all().find((el) => !el.matches("[data-last]")) ?? null;
      put?.focus();
    };

    let moved = false;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "GoBack" || e.key === "BrowserBack") {
        e.preventDefault();
        return onBack();
      }
      const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!dir) return;
      e.preventDefault();
      moved = true;
      const now = document.activeElement as HTMLElement | null;
      if (!now || !area()?.contains(now) || !now.matches(CAN)) {
        first();
        // Nothing but the button in the corner to go to.
        if (!area()?.contains(document.activeElement)) all()[0]?.focus();
        return;
      }
      const a = now.getBoundingClientRect();
      let best: HTMLElement | null = null, least = Infinity;
      for (const el of all()) {
        if (el === now) continue;
        const b = el.getBoundingClientRect();
        const dx = b.left + b.width / 2 - a.left - a.width / 2, dy = b.top + b.height / 2 - a.top - a.height / 2;
        const ahead = dx * dir[0] + dy * dir[1], aside = Math.abs(dx * dir[1]) + Math.abs(dy * dir[0]);
        if (ahead < 4 || (dir[0] && aside > a.height + b.height)) continue;
        const far = ahead + aside * 2;
        if (far < least) { least = far; best = el; }
      }
      best?.focus();
      best?.scrollIntoView({ block: "nearest" });
    };
    window.addEventListener("keydown", onKey);

    // A new page, or the button in focus went away: the focus must be somewhere, or a remote has nothing to press.
    const settle = () => {
      const a = area();
      if (!a) return;
      if (!a.contains(document.activeElement) || document.activeElement === a) return first();
      // Start opens up only once enough people are in. Until someone chooses for themselves, it is what OK should press.
      const start = a.querySelector<HTMLElement>("[data-first]:not(:disabled)");
      if (!moved && document.activeElement === put && start && start !== put) first();
    };
    first();
    const seen = new MutationObserver(settle);
    if (root.current) seen.observe(root.current, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled"] });
    return () => {
      window.removeEventListener("keydown", onKey);
      seen.disconnect();
    };
  }, [root, onBack, page]);
}
