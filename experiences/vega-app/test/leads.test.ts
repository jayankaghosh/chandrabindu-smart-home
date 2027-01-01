import {along, turns} from '../src/games/leads';

test('a lead is between its places, and rests at either end', () => {
  const n = {t: [0, 40, 80], v: [0, 100, 50]};
  expect([-5, 20, 60, 900].map(x => along(n, x))).toEqual([0, 50, 75, 50]);
});

test('the ball still touches the plank it bounces off', () => {
  // Up to the wood at 950, and back from it.
  const n = {t: [0, 40, 80, 120, 160], v: [860, 905, 950, 900, 850]};
  expect(turns(n, 10)).toEqual([80, 160]);
  expect(turns(n, 100)).toEqual([160]);
  // All of it came too late.
  expect(turns(n, 300)).toEqual([300]);
});

test('a voice that only trembles is no turn', () => {
  expect(turns({t: [0, 40, 80, 120], v: [300, 303, 299, 302]}, 0)).toEqual([120]);
});
