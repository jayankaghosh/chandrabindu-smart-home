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

/** Presses the page must hear too. */
export const ASKED = ['up', 'down', 'left', 'right', 'select'];
/** Every second for this long the page is asked; a page being changed for another answers late. */
export const STUCK_MS = 6000;

/** The page answers once it has drawn again, with when it last heard a key. One that never listened before starts as if it just had. */
export const ALIVE_JS = `(() => {
  if (!window.gnHeard) { window.gnHeard = Date.now(); addEventListener('keydown', () => { window.gnHeard = Date.now(); }, true); }
  requestAnimationFrame(() => requestAnimationFrame(() => window.ReactNativeWebView.postMessage('heard ' + window.gnHeard)));
})(); true;`;

/** True when the page drew and heard the press made at `pressedAt`: it isn't stuck. */
export function alive(message: string, pressedAt: number): boolean {
  const at = /^heard (\d+)$/.exec(message);
  return at !== null && Number(at[1]) >= pressedAt - 500;
}
