// Which addresses belong to Game Nights, and what Back does to its page.

/** True while the web view is on the hub's Game Nights page; anywhere else (its way out, or a sign-in page) ends it. */
export function inGames(url: string, address: string): boolean {
  const at = `${address}/games`;
  return url === at || (url.startsWith(at) && '?#/'.includes(url[at.length]));
}

/** Back is the page's own: it pauses a game, closes a sheet, or goes to "/" from its first page. A page that isn't up yet just leaves. */
export const BACK_JS = `document.querySelector('.gn-tv') ? window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'})) : location.assign('/'); true;`;

const SETTLE_MS = 5000;

/** How long the web view must stay up. Taking it away while its engine is still starting closes the whole app. */
export function stayMs(
  shownAt: number | null,
  loaded: boolean,
  now: number,
): number {
  return shownAt === null || loaded
    ? 0
    : Math.max(0, shownAt + SETTLE_MS - now);
}
