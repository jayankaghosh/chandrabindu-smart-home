// Vega's AsyncStorage throws on multiGet([]); entries() must not ask for no keys.
const store: Record<string, string> = {'tv-series:h|u|TV/Lost': '1:2:3:TV/Lost/a.mp4', other: 'x'};
jest.mock(
  '@amazon-devices/react-native-async-storage__async-storage',
  () => ({
    getAllKeys: async () => Object.keys(store),
    multiGet: async (keys: string[]) => {
      if (!keys.length) throw new Error('At least one key is needed for this operation');
      return keys.map(k => [k, store[k] ?? null]);
    },
  }),
  {virtual: true},
);
import {entries} from '../src/api/storage';

test('entries by prefix, and an empty prefix match is just empty', async () => {
  expect(await entries('tv-series:h|u|')).toEqual({'TV/Lost': '1:2:3:TV/Lost/a.mp4'});
  expect(await entries('drive-resume:h|u|')).toEqual({});
});
