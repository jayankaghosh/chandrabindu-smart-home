import { ArrowBigDown, ArrowBigUp } from "lucide-react";

export const num = (n: number) => n.toLocaleString("en-US");
export interface Try { n: number; say: "higher" | "lower" | "found" }

/** The whole range standing up, with what is ruled out shut off from above and below. */
export function Tube({ from, to, range, w, h }: { from: number; to: number; range: number; w: number; h: number }) {
  // The last few of ten thousand would be too thin to see.
  const thin = 0.07, a = (from - 1) / range, b = to / range, grow = Math.max(0, thin - (b - a)) / 2;
  const low = Math.min(1 - thin, Math.max(0, a - grow)), top = Math.max(thin, Math.min(1, b + grow));
  return (
    <div className="mr-tube" style={{ width: w, height: h }} aria-hidden>
      <i className="up" style={{ transform: `translateY(${(1 - low) * 100}%)` }} />
      <i className="down" style={{ transform: `translateY(${-top * 100}%)` }} />
    </div>
  );
}

/** Guesses so far, the newest first. */
export const Chips = ({ list, most }: { list: Try[]; most: number }) => (
  <>{list.slice(-most).reverse().map((g) => <span key={g.n} className={`mr-chip ${g.say}`}>{num(g.n)}{g.say === "higher" ? <ArrowBigUp size={20} fill="currentColor" aria-label="higher" /> : <ArrowBigDown size={20} fill="currentColor" aria-label="lower" />}</span>)}</>
);
