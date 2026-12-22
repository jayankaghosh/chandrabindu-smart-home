import {normalizeAddress, fileUrl, request, requestText, probe, knock, onUnauthorized, errorText, HubError} from '../src/api/hub';

const reply = (status: number, json?: unknown) =>
  Promise.resolve({status, json: async () => json, text: async () => (json === undefined ? '' : JSON.stringify(json))});
const mockFetch = (f: (...a: any[]) => any) => ((globalThis as any).fetch = jest.fn(f));

test('normalizeAddress', () => {
  expect(normalizeAddress('192.168.68.68/')).toBe('http://192.168.68.68');
  expect(normalizeAddress('HTTP://Hub.Local:80')).toBe('http://hub.local');
  expect(normalizeAddress('https://x.test:443/')).toBe('https://x.test');
  expect(normalizeAddress('hub.local:3158')).toBe('http://hub.local:3158');
});

test('fileUrl encodes the path', () => {
  expect(fileUrl('http://h', 'joy/Films/A & B #1?.mkv')).toBe(
    'http://h/api/drive/file?path=joy%2FFilms%2FA%20%26%20B%20%231%3F.mkv',
  );
});

test('401 is unauthorized and keeps the body message', async () => {
  mockFetch(() => reply(401));
  await expect(request('http://h', '/x')).rejects.toMatchObject({kind: 'unauthorized', message: 'unauthorized'});
  mockFetch(() => reply(401, {error: 'That took too long. Sign in again.', expired: true}));
  await expect(request('http://h', '/x')).rejects.toMatchObject({status: 401, message: 'That took too long. Sign in again.'});
});

test('a 401 reports the refused token, and only for token-bearing calls', async () => {
  const seen = jest.fn();
  onUnauthorized(seen);
  mockFetch(() => reply(401));
  await expect(request('http://h', '/api/auth/login', {method: 'POST'})).rejects.toBeTruthy();
  expect(seen).not.toHaveBeenCalled();
  await expect(request('http://h', '/x', {token: 't1'})).rejects.toBeTruthy();
  expect(seen).toHaveBeenCalledWith('t1');
  onUnauthorized(null);
});

test('knock tells nothing from something else', async () => {
  mockFetch(() => Promise.reject(new Error('down')));
  expect(await knock('http://h')).toBe('unreachable');
  mockFetch(() => reply(404, {}));
  expect(await knock('http://h')).toBe('notHub');
  mockFetch(() => Promise.resolve({status: 200, text: async () => '<html>'}));
  expect(await knock('http://h')).toBe('notHub');
  mockFetch(() => reply(200, {name: 'Chandrabindu Smart Home', hubId: 'h1', onboarded: false}));
  expect(await knock('http://h')).toMatchObject({hubId: 'h1', onboarded: false});
});

test('other failures are server errors with the body message', async () => {
  mockFetch(() => reply(503, {error: 'drive not connected'}));
  await expect(request('http://h', '/x')).rejects.toMatchObject({kind: 'server', status: 503, message: 'drive not connected'});
});

test('network failure is unreachable', async () => {
  mockFetch(() => Promise.reject(new Error('down')));
  await expect(request('http://h', '/x')).rejects.toMatchObject({kind: 'unreachable'});
});

test('sends bearer, json body and accept; {} for a bodiless POST', async () => {
  const f = mockFetch(() => reply(200, {ok: true}));
  await request('http://h', '/x', {method: 'POST', token: 't'});
  const init = f.mock.calls[0][1];
  expect(init.headers).toMatchObject({Authorization: 'Bearer t', Accept: 'application/json'});
  expect(init.body).toBe('{}');
});

test('requestText sends Range and returns raw text', async () => {
  const f = mockFetch(() => Promise.resolve({status: 206, text: async () => '﻿hi'}));
  expect(await requestText('http://h/f', {token: 't', range: 'bytes=0-9'})).toBe('﻿hi');
  expect(f.mock.calls[0][1].headers).toMatchObject({Range: 'bytes=0-9', Authorization: 'Bearer t'});
});

test('probe', async () => {
  mockFetch(() => reply(200, {name: 'Something else'}));
  expect(await probe('http://h')).toBeNull();
  mockFetch(() => reply(200, {name: 'Chandrabindu Smart Home', hubId: 'h1'}));
  expect(await probe('http://h')).toEqual({name: 'Chandrabindu Smart Home', hubId: 'h1', onboarded: true, lanUrl: undefined});
  mockFetch(() => Promise.reject(new Error('x')));
  expect(await probe('http://h')).toBeNull();
});

test('errorText', () => {
  expect(errorText(new HubError('unreachable', 'x'))).toBe("That didn't reach the hub. Try again.");
  expect(errorText(new HubError('server', 'nope', 500))).toBe('nope');
  expect(errorText(new Error('x'))).toBe('Something went wrong.');
});
