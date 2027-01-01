/** The note in a slice of sound in half tones (60 is the middle C), or null when nobody is singing. */
export function pitch(x: Float32Array, rate: number, quiet = 0.008): number | null {
  const n = x.length;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += x[i] * x[i];
  if (Math.sqrt(sum / n) < quiet) return null;
  // How much the sound is like itself a moment later: most like it after one whole wave.
  const lo = Math.floor(rate / 1100), hi = Math.min(n >> 1, Math.ceil(rate / 70)), like = new Float32Array(hi + 2);
  for (let lag = lo - 1; lag <= hi + 1; lag++) {
    let a = 0, e = 0;
    for (let i = 0; i < n - lag; i++) { a += x[i] * x[i + lag]; e += x[i] * x[i] + x[i + lag] * x[i + lag]; }
    like[lag] = e ? (2 * a) / e : 0;
  }
  const peaks: number[] = [];
  let best = 0;
  for (let l = lo; l <= hi; l++) if (like[l] > like[l - 1] && like[l] >= like[l + 1]) { peaks.push(l); best = Math.max(best, like[l]); }
  if (best < 0.8) return null;
  // The first that is nearly as good as the best: the later ones are two and three waves.
  const l = peaks.find((p) => like[p] >= best * 0.93)!, a = like[l - 1], b = like[l], c = like[l + 1];
  return 69 + 12 * Math.log2(rate / (l + (a - c) / (2 * (a - 2 * b + c) || 1)) / 440);
}
