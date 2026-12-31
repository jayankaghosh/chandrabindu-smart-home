// "Open in the app" on the page a game's QR code opens.

/** Which phone's way of opening the app works here. Null on a computer, and inside the app itself. */
export function appPhone(ua: string, touchPoints: number): "android" | "iphone" | null {
  if (ua.includes("ChandrabinduApp")) return null;
  if (/Android/.test(ua)) return "android";
  // An iPad says it is a Mac, but no Mac has a touch screen.
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1) ? "iphone" : null;
}

/** Where to send the browser. Android's opens this page again with web=1 when the app isn't on the phone. */
export function appLink(phone: "android" | "iphone", origin: string, code: string): string {
  const c = encodeURIComponent(code), where = `play?hub=${encodeURIComponent(origin)}&c=${c}`;
  if (phone === "iphone") return `chandrabindu://${where}`;
  return `intent://${where}#Intent;scheme=chandrabindu;package=com.chandrabindu.home;S.browser_fallback_url=${encodeURIComponent(`${origin}/play?c=${c}&web=1`)};end`;
}
