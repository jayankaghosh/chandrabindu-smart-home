"use client";

import { useEffect } from "react";

/** What the browser tab says: "Chandrabindu | Memento". */
export const pageTitle = (name: string) => (name ? `Chandrabindu | ${name}` : "Chandrabindu");

/** Names the tab after the page showing, "" for home. Undefined leaves it to the page lying over this one or inside it. */
export function usePageTitle(name: string | undefined) {
  useEffect(() => {
    if (name === undefined) return;
    document.title = pageTitle(name);
    // Next.js sometimes puts the plain title back while the page is still loading.
    const watch = new MutationObserver(() => { if (name && document.title === pageTitle("")) document.title = pageTitle(name); });
    watch.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => watch.disconnect();
  }, [name]);
}
