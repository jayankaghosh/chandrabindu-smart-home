// Pairing-code and sign-in rules. Port of Pairing in Tv.kt and the login error mapping.
import {HubError} from '../api/hub';

export const cleanCode = (input: string) => input.replace(/\D/g, '').slice(0, 6);
export const codeReady = (code: string) => /^\d{6}$/.test(code);

export function pairingError(status: number, message?: string): string {
  if (status === 401) return "That code didn't work. Codes last 5 minutes and work once; make a new one.";
  if (status === 403 || status === 503) return "This hub doesn't take pairing codes from a TV yet. Sign in with your password instead.";
  return message?.trim() || 'Something went wrong.';
}

export function loginError(e: HubError): string {
  if (e.status === 401) return 'Wrong username or password.';
  if (e.kind === 'server' && e.message.trim()) return e.message;
  return "Can't reach your home hub.";
}

export function twoFactorKind(res: unknown): 'verify' | 'setup' | null {
  const r = res as {twoFactor?: unknown; challenge?: unknown} | null;
  // Verifying needs the challenge to send back; without one the step can't succeed.
  if (r?.twoFactor === 'verify') return typeof r.challenge === 'string' && r.challenge ? 'verify' : null;
  return r?.twoFactor === 'setup' ? 'setup' : null;
}

/** A failed 2FA step: a 401 means only that the step expired (sign in again), never a lost session. */
export function twoFactorError(e: unknown): {expired: boolean; message: string} {
  if (e instanceof HubError && e.status === 401) return {expired: true, message: 'That took too long. Sign in again.'};
  if (e instanceof HubError && e.kind === 'server' && e.message.trim()) return {expired: false, message: e.message};
  return {expired: false, message: "Can't reach your home hub."};
}

/** The digit a remote key stands for ("5", "num_5", "digit5"), else null. */
export function digitOf(type: string): string | null {
  return /^(?:num|digit|key)?_?(\d)$/i.exec(type)?.[1] ?? null;
}
