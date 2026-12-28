jest.mock(
  '@amazon-devices/react-native-async-storage__async-storage',
  () => ({getItem: async () => null, setItem: async () => {}, removeItem: async () => {}}),
  {virtual: true},
);
import {act, renderHook} from '@testing-library/react-native';
import {runs, useLinkQr} from '../src/session/linkQr';

const flush = (ms: number) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
let answers: Record<string, [number, any][]>;
let asked: any[];
beforeEach(() => {
  jest.useFakeTimers();
  asked = [];
  (globalThis as any).fetch = jest.fn(async (url: string, init: any) => {
    const path = url.replace('http://hub', '');
    asked.push([path, JSON.parse(init.body)]);
    const list = answers[path];
    const [status, json] = list.length > 1 ? list.shift()! : list[0];
    return {status, json: async () => json, text: async () => JSON.stringify(json)};
  });
});
afterEach(() => jest.useRealTimers());

const ASK = '/api/pairing/request', POLL = '/api/pairing/request/poll';

test('shows the QR, signs in once approved, and shows a new one if that failed', async () => {
  answers = {
    [ASK]: [[200, {secret: 's1', qr: ['10', '01']}], [200, {secret: 's2', qr: ['11', '01']}]],
    [POLL]: [[200, {state: 'waiting'}], [200, {state: 'approved', code: '123456'}], [200, {state: 'waiting'}]],
  };
  const onCode = jest.fn(async () => {});
  const {result, unmount} = renderHook(() => useLinkQr('http://hub', onCode));
  await flush(0);
  expect(result.current).toEqual(['10', '01']);
  expect(asked[0][1]).toMatchObject({client: 'vega-tv', hub: 'http://hub'});
  await flush(6000);
  expect(onCode).toHaveBeenCalledTimes(1);
  expect(onCode).toHaveBeenCalledWith('123456');
  expect(result.current).toEqual(['11', '01']);
  unmount();
  const n = asked.length;
  await flush(20000);
  expect(asked.length).toBe(n);
});

test('an expired QR is replaced, and a lost poll is asked again', async () => {
  answers = {[ASK]: [[200, {secret: 's1', qr: ['1']}], [200, {secret: 's2', qr: ['0']}]], [POLL]: [[502, {}], [200, {state: 'gone'}], [200, {state: 'waiting'}]]};
  const {result, unmount} = renderHook(() => useLinkQr('http://hub', async () => {}));
  await flush(3000);
  expect(result.current).toEqual(['1']);
  await flush(6000);
  expect(result.current).toEqual(['0']);
  unmount();
});

test('a hub from before this shows no QR and is left alone', async () => {
  answers = {[ASK]: [[404, {}]]};
  const {result, unmount} = renderHook(() => useLinkQr('http://hub', async () => {}));
  await flush(60000);
  expect(result.current).toBeNull();
  expect(asked.length).toBe(1);
  unmount();
});

test('runs', () => {
  expect(runs('0110100')).toEqual([[1, 2], [4, 1]]);
  expect(runs('11')).toEqual([[0, 2]]);
});
