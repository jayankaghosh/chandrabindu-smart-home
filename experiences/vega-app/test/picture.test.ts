import {pickPicture} from '../src/drive/picture';

test('a video shows nothing until its poster lookup is done, then the poster or else the thumbnail', () => {
  expect(pickPicture('video', 'thumb', undefined)).toBeNull();
  expect(pickPicture('video', 'thumb', 'poster')).toBe('poster');
  expect(pickPicture('video', 'thumb', null)).toBe('thumb');
});

test('other kinds use the thumbnail and never wait', () => {
  expect(pickPicture('image', 'thumb', undefined)).toBe('thumb');
  expect(pickPicture('pdf', null, undefined)).toBeNull();
});
