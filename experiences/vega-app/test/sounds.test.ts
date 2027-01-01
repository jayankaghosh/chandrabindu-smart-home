const players: any[] = [];
jest.mock('@amazon-devices/react-native-w3cmedia', () => ({
  AudioContentType: {},
  AudioUsageType: {},
  AudioPlayer: class {
    volume = 1;
    play = jest.fn(async () => {});
    pause = jest.fn();
    load = jest.fn();
    initialize = jest.fn(async () => {});
    deinitialize = jest.fn(async () => {});
    constructor() {
      players.push(this);
    }
  },
}));
import {createSounds} from '../src/games/sounds';

beforeEach(() => {
  players.length = 0;
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());

test('a sound is loaded once and played at its time', async () => {
  const s = createSounds('http://hub');
  s.hear({play: [{src: '/a.wav', in: 100}]});
  await jest.advanceTimersByTimeAsync(50);
  expect(players[0].src).toBe('http://hub/a.wav');
  expect(players[0].play).not.toHaveBeenCalled();
  await jest.advanceTimersByTimeAsync(100);
  s.hear({play: [{src: '/a.wav', in: 0}]});
  await jest.advanceTimersByTimeAsync(10);
  expect(players).toHaveLength(1);
  expect(players[0].play).toHaveBeenCalledTimes(2);
});

test('quiet stops what was still to come', async () => {
  const s = createSounds('http://hub');
  s.hear({play: [{src: '/a.wav', in: 500}]});
  s.hear({quiet: 1});
  await jest.advanceTimersByTimeAsync(1000);
  expect(players[0].play).not.toHaveBeenCalled();
});

test('the tune goes round softly, gets quieter, and stops on the way out', async () => {
  const s = createSounds('http://hub');
  s.hear({music: {src: '/m.m4a', loud: 0.4}});
  await jest.advanceTimersByTimeAsync(600);
  const p = players[0];
  expect([p.loop, p.volume, p.play.mock.calls.length]).toEqual([true, 0.4, 1]);
  s.hear({music: {src: '/m.m4a', loud: 0.1}});
  await jest.advanceTimersByTimeAsync(600);
  expect(players).toHaveLength(1);
  expect(p.volume).toBeCloseTo(0.1);
  s.close();
  expect(p.deinitialize).toHaveBeenCalled();
});

test('a silent build makes no player at all', () => {
  const s = createSounds('http://hub', true);
  s.hear({play: [{src: '/a.wav', in: 0}], music: {src: '/m.m4a', loud: 1}});
  expect(players).toHaveLength(0);
});
