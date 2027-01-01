// Shared by the TV and the phone.

export const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
/** What a turn came to. */
export const came = (w: { ms: number | null; n: number }) => (w.ms !== null ? secs(w.ms) : `${w.n} ${w.n === 1 ? "plank" : "planks"}`);
/** The planks of the way, with the ones already through. */
export const Dots = ({ of, n }: { of: number; n: number }) => (
  <div className="sg-dots" role="img" aria-label={`${n} of ${of} planks`}>{Array.from({ length: of }, (_, i) => <span key={i} className={i < n ? "by" : i === n ? "on" : undefined} />)}</div>
);
