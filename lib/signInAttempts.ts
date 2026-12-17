// A small brute-force speed bump shared by the password and code steps of sign-in
// (in memory, per server instance): more than 10 failures in a minute -> wait.

let failures = 0;
let windowStart = Date.now();

function roll(): void {
  if (Date.now() - windowStart > 60_000) {
    failures = 0;
    windowStart = Date.now();
  }
}

export function tooManyAttempts(): boolean {
  roll();
  return failures > 10;
}

export function recordFailure(): void {
  roll();
  failures++;
}
