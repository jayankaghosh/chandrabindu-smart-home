// Pairing-code rules. Port of Pairing in Tv.kt.

export const cleanCode = (input: string) => input.replace(/\D/g, '').slice(0, 6);
export const codeReady = (code: string) => /^\d{6}$/.test(code);

export function pairingError(status: number, message?: string): string {
  if (status === 401) return "That code didn't work. Codes last 5 minutes and work once; make a new one.";
  if (status === 403 || status === 503) return "This hub doesn't take pairing codes from a TV yet. Update it first.";
  return message?.trim() || 'Something went wrong.';
}

/** The digit a remote key stands for ("5", "num_5", "digit5"), else null. */
export function digitOf(type: string): string | null {
  return /^(?:num|digit|key)?_?(\d)$/i.exec(type)?.[1] ?? null;
}
