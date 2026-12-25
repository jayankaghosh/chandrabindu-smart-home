"use client";

import { useEffect } from "react";

/** What the browser tab says: "Chandrabindu | Memento". */
export const pageTitle = (name: string) => (name ? `Chandrabindu | ${name}` : "Chandrabindu");

/** Names the tab after the page showing, "" for home. Undefined leaves it to the page lying over this one or inside it. */
export function usePageTitle(name: string | undefined) {
  useEffect(() => {
    if (name !== undefined) document.title = pageTitle(name);
  }, [name]);
}
