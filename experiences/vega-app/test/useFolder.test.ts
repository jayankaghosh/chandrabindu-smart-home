import {loadFolder} from '../src/drive/useFolder';

const reply = (status: number, json?: unknown) =>
  Promise.resolve({status, json: async () => json, text: async () => JSON.stringify(json)});

test('lists a folder once, by name, and retries after a failure', async () => {
  const entry = {path: 'Films/A.mp4', name: 'A.mp4', parent: 'Films', kind: 'video', size: 1, mtime: 1};
  const f = jest.fn().mockImplementationOnce(() => reply(503)).mockImplementation(() => reply(200, {entries: [entry]}));
  (globalThis as any).fetch = f;
  await expect(loadFolder('http://h', 't', 'Films')).rejects.toMatchObject({kind: 'server'});
  expect(await loadFolder('http://h', 't', 'Films')).toEqual([entry]);
  expect(await loadFolder('http://h', 't', 'Films')).toEqual([entry]);
  expect(f).toHaveBeenCalledTimes(2);
  expect(f.mock.calls[1][0]).toBe('http://h/api/drive/list?scope=shared&path=Films&sort=name&order=asc');
  expect(f.mock.calls[1][1].headers.Authorization).toBe('Bearer t');
});
