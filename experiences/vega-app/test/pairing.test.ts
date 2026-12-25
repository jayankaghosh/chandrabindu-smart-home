import {cleanCode, codeReady, digitOf, pairingError} from '../src/session/pairing';

test('cleanCode and codeReady', () => {
  expect(cleanCode('12a 34-5678')).toBe('123456');
  expect(codeReady('12345')).toBe(false);
  expect(codeReady('123456')).toBe(true);
});

test('pairingError', () => {
  expect(pairingError(401)).toBe("That code didn't work. Codes last 5 minutes and work once; make a new one.");
  const tv = "This hub doesn't take pairing codes from a TV yet. Update it first.";
  expect(pairingError(403)).toBe(tv);
  expect(pairingError(503)).toBe(tv);
  expect(pairingError(500, 'Boom')).toBe('Boom');
  expect(pairingError(500, ' ')).toBe('Something went wrong.');
});

test('digitOf reads remote digit keys', () => {
  expect(digitOf('7')).toBe('7');
  expect(digitOf('num_3')).toBe('3');
  expect(digitOf('digit0')).toBe('0');
  expect(digitOf('select')).toBeNull();
});
