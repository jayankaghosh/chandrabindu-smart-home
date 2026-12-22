import {driveBack, homeBack} from '../src/tv/nav';

test('drive back closes the search, clears the query, goes to the top bar, then leaves', () => {
  expect(driveBack(true, true, false)).toBe('closeSearch');
  expect(driveBack(true, false, true)).toBe('closeSearch');
  expect(driveBack(false, true, false)).toBe('clearQuery');
  expect(driveBack(false, true, true)).toBe('clearQuery');
  expect(driveBack(false, false, false)).toBe('toTop');
  expect(driveBack(false, false, true)).toBe('toLauncher');
});

test('home back goes to the rail, then Home, then leaves', () => {
  expect(homeBack(false, false)).toBe('toRail');
  expect(homeBack(false, true)).toBe('toRail');
  expect(homeBack(true, false)).toBe('toHomeView');
  expect(homeBack(true, true)).toBe('toLauncher');
});
