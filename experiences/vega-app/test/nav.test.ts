import {driveBack, homeBack} from '../src/tv/nav';

test('drive back goes to Home, then the menu, then leaves', () => {
  expect(driveBack(false, false)).toBe('toDriveHome');
  expect(driveBack(true, false)).toBe('toDriveHome');
  expect(driveBack(false, true)).toBe('toMenu');
  expect(driveBack(true, true)).toBe('toLauncher');
});

test('home back goes to the rail, then Home, then leaves', () => {
  expect(homeBack(false, false)).toBe('toRail');
  expect(homeBack(false, true)).toBe('toRail');
  expect(homeBack(true, false)).toBe('toHomeView');
  expect(homeBack(true, true)).toBe('toLauncher');
});
