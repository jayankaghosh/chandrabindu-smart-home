// For the TV apps: the app itself moves the focus (it knows where every button is) and tells the hub what is pressed.
import { useEffect } from "react";
import { screen } from "@/lib/tvScreens/screen";

export function useRemote(_root: unknown, onBack: () => void, page: string) {
  useEffect(() => { screen.back = onBack; screen.page = page; screen.changed(); }, [onBack, page]);
}
