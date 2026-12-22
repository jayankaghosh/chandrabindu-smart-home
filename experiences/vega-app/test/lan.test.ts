import {pickLan} from '../src/api/lan';

const meta = {hubId: 'h1', lanUrl: '192.168.68.68'};
test('picks the normalised LAN url when both hub ids match ours', () => {
  expect(pickLan('h1', meta, {hubId: 'h1'})).toBe('http://192.168.68.68');
});
test('null when the LAN hub differs, is missing, or ids/url are absent', () => {
  expect(pickLan('h1', meta, {hubId: 'h2'})).toBeNull();
  expect(pickLan('h1', meta, null)).toBeNull();
  expect(pickLan(undefined, {lanUrl: '1.2.3.4'}, {})).toBeNull();
  expect(pickLan('h1', {hubId: 'h1'}, {hubId: 'h1'})).toBeNull();
  expect(pickLan('h1', {hubId: 'h2', lanUrl: 'x'}, {hubId: 'h1'})).toBeNull();
});
