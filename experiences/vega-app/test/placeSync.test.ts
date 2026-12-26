import {createPlaceSync, news, SEND_EVERY_MS} from '../src/drive/placeSync';
import {Places} from '../src/drive/library';

const mia = {hubId: 'h', username: 'mia'};
const none = (): Places => ({films: {}, series: {}});
function device(send: jest.Mock) {
  const kept = none();
  const sync = createPlaceSync({
    read: () => ({films: {...kept.films}, series: {...kept.series}}),
    write: (_w, kind, k, v) => {
      kept[kind][k] = v;
    },
    send,
  });
  return {kept, ...sync};
}
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('news leaves alone what changed here meanwhile', () => {
  expect(news({a: '1', b: '1'}, {a: '1', b: '2', d: '4'}, {a: '9', b: '9', c: '9', d: '9'})).toEqual([['a', '9'], ['c', '9']]);
});

test('sync sends what is here and takes over what the hub knows', async () => {
  const send = jest.fn(async () => ({films: {a: '5:9:2', b: '1:9:1'}, series: {Lost: '5:9:2:a'}}));
  const d = device(send);
  d.kept.films.a = '1:9:1';
  expect(await d.sync(mia)).toEqual({films: {a: '5:9:2', b: '1:9:1'}, series: {Lost: '5:9:2:a'}});
  expect(send).toHaveBeenCalledWith(mia, {films: {a: '1:9:1'}, series: {}});
});

test('without the hub the places kept here are used', async () => {
  const d = device(jest.fn().mockRejectedValue(new Error('gone')));
  d.kept.films.a = '1:9:1';
  expect(await d.sync(mia)).toEqual({films: {a: '1:9:1'}, series: {}});
});

test('saving keeps the place at once and tells the hub now and then, film and series together', async () => {
  const send = jest.fn(async (_who: unknown, p: Places) => p);
  const d = device(send);
  await d.save(mia, 'films', 'a', '1:9:1');
  await d.save(mia, 'series', 'Lost', '1:9:1:a');
  expect(d.kept).toEqual({films: {a: '1:9:1'}, series: {Lost: '1:9:1:a'}});
  await jest.advanceTimersByTimeAsync(1000);
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenLastCalledWith(mia, {films: {a: '1:9:1'}, series: {Lost: '1:9:1:a'}});
  await d.save(mia, 'films', 'a', '2:9:2');
  await d.save(mia, 'films', 'a', '3:9:3');
  await jest.advanceTimersByTimeAsync(SEND_EVERY_MS - 1000);
  expect(send).toHaveBeenCalledTimes(1);
  await jest.advanceTimersByTimeAsync(1000);
  expect(send).toHaveBeenCalledTimes(2);
  expect(send).toHaveBeenLastCalledWith(mia, {films: {a: '3:9:3'}, series: {}});
});

test("one person's places are never sent as another's", async () => {
  const send = jest.fn(async (_who: unknown, p: Places) => p);
  const d = device(send);
  await d.save(mia, 'films', 'a', '1:9:1');
  await d.save({hubId: 'h', username: 'dad'}, 'films', 'b', '1:9:1');
  await jest.advanceTimersByTimeAsync(1000);
  expect(send.mock.calls).toEqual([[{hubId: 'h', username: 'dad'}, {films: {b: '1:9:1'}, series: {}}]]);
});

test('several places are kept at once and go to the hub together', async () => {
  const send = jest.fn(async (_who: unknown, p: Places) => p);
  const d = device(send);
  const all = {films: {a: '0:0:9', b: '0:0:9'}, series: {Lost: '0:0:9:a'}};
  await d.saveAll(mia, all);
  expect(d.kept).toEqual(all);
  await jest.advanceTimersByTimeAsync(1000);
  expect(send.mock.calls).toEqual([[mia, all]]);
});
