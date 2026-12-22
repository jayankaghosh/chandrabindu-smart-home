import {cleanCode, codeReady, digitOf, loginError, pairingError, twoFactorError, twoFactorKind} from '../src/session/pairing';
import {HubError} from '../src/api/hub';

test('cleanCode and codeReady', () => {
  expect(cleanCode('12a 34-5678')).toBe('123456');
  expect(codeReady('12345')).toBe(false);
  expect(codeReady('123456')).toBe(true);
});

test('pairingError', () => {
  expect(pairingError(401)).toBe("That code didn't work. Codes last 5 minutes and work once; make a new one.");
  const tv = "This hub doesn't take pairing codes from a TV yet. Sign in with your password instead.";
  expect(pairingError(403)).toBe(tv);
  expect(pairingError(503)).toBe(tv);
  expect(pairingError(500, 'Boom')).toBe('Boom');
  expect(pairingError(500, ' ')).toBe('Something went wrong.');
});

test('loginError', () => {
  expect(loginError(new HubError('unauthorized', 'unauthorized', 401))).toBe('Wrong username or password.');
  expect(loginError(new HubError('server', 'Too many attempts.', 429))).toBe('Too many attempts.');
  expect(loginError(new HubError('unreachable', 'unreachable'))).toBe("Can't reach your home hub.");
});

test('twoFactorKind', () => {
  expect(twoFactorKind({twoFactor: 'verify', challenge: 'c'})).toBe('verify');
  expect(twoFactorKind({twoFactor: 'setup'})).toBe('setup');
  expect(twoFactorKind({token: 't'})).toBeNull();
  expect(twoFactorKind(null)).toBeNull();
  expect(twoFactorKind({twoFactor: 'verify'})).toBeNull();
  expect(twoFactorKind({twoFactor: 'verify', challenge: ''})).toBeNull();
});

test('twoFactorError: a 401 is an expired step, not a wrong password', () => {
  const late = {expired: true, message: 'That took too long. Sign in again.'};
  expect(twoFactorError(new HubError('unauthorized', 'Sign in again.', 401))).toEqual(late);
  expect(twoFactorError(new HubError('server', "That code isn't right, or was already used.", 400))).toEqual({
    expired: false,
    message: "That code isn't right, or was already used.",
  });
  expect(twoFactorError(new HubError('unreachable', 'unreachable'))).toEqual({expired: false, message: "Can't reach your home hub."});
});

test('digitOf reads remote digit keys', () => {
  expect(digitOf('7')).toBe('7');
  expect(digitOf('num_3')).toBe('3');
  expect(digitOf('digit0')).toBe('0');
  expect(digitOf('select')).toBeNull();
});
