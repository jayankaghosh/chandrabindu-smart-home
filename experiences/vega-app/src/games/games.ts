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
const STUCK_MS = 6000;
/** One that runs but shows nothing new won't start again by itself: the TV has stopped drawing it. */
const FROZEN_MS = 3000;

/** How long after a press the page is given up on. */
export const giveUpMs = (runs: boolean) => (runs ? FROZEN_MS : STUCK_MS);
/** How long a page may take to open. Now and then one never starts running, and only opening it again helps. One that runs
    is just slow. */
export const openMs = (runs: boolean) => (runs ? 20000 : STUCK_MS);

/** The page says when it last heard a key: at once, and again when it has drawn. One that never listened before starts as if it just had. */
export const ALIVE_JS = `(() => {
  if (!window.gnHeard) { window.gnHeard = Date.now(); addEventListener('keydown', () => { window.gnHeard = Date.now(); }, true); }
  const say = (what) => window.ReactNativeWebView.postMessage(what + ' ' + window.gnHeard);
  say('heard');
  requestAnimationFrame(() => requestAnimationFrame(() => say('drew')));
})(); true;`;

/** What the page's answer says about the press made at `pressedAt`: it was drawn, it was only heard, or neither. */
export function answer(message: string, pressedAt: number): 'drew' | 'heard' | null {
  const said = /^(drew|heard) (\d+)$/.exec(message);
  return said && Number(said[2]) >= pressedAt - 500 ? (said[1] as 'drew' | 'heard') : null;
}
