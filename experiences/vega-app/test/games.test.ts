import {answer, giveUpMs, inGames, openMs, stayMs} from '../src/games/games';

const hub = 'http://192.168.68.68';

test('every page of Game Nights stays in the web view', () => {
  for (const u of [
    '/games',
    '/games?g=liar',
    '/games?g=liar&how',
    '/games#x',
    '/games/',
  ])
    expect(inGames(hub + u, hub)).toBe(true);
});

test('the way out, a sign-in page and other sites end it', () => {
  for (const u of ['/', '/login?next=/games', '/gamesroom', '/home'])
    expect(inGames(hub + u, hub)).toBe(false);
  expect(inGames('http://192.168.68.68.example.com/games', hub)).toBe(false);
});

test('the web view stays until it has loaded, or has had time to start', () => {
  expect(stayMs(null, false, 1000)).toBe(0);
  expect(stayMs(1000, false, 1200)).toBe(4800);
  expect(stayMs(1000, false, 9000)).toBe(0);
  expect(stayMs(1000, true, 1200)).toBe(0);
});

test('a press is followed up until the page has drawn it', () => {
  expect(answer('drew 10000', 10200)).toBe('drew');
  expect(answer('heard 12000', 10200)).toBe('heard');
  expect(answer('drew 9000', 10200)).toBe(null);
  expect(answer('something else', 10200)).toBe(null);
});

test('a page that runs but does not draw is given up on sooner than a silent one', () => {
  expect(giveUpMs(true)).toBeLessThan(giveUpMs(false));
});

test('a page that never starts running is opened again sooner than a slow one', () => {
  expect(openMs(false)).toBeLessThan(openMs(true));
});
