// Shared by the TV and the phone.
export const runs = (n: number) => `${n} ${n === 1 ? "run" : "runs"}`;
/** What each ball was, and the ones still to come. */
export const Dots = ({ marks, togo = 0, gold = false }: { marks: string[]; togo?: number; gold?: boolean }) => (
  <>{marks.map((m, i) => <span key={i} className={`sx-dot ${m === "6" || m === "12" ? "six" : m === "4" || m === "8" ? "four" : m === "W" ? "w" : ""}`}>{m === "0" ? "•" : m}</span>)}{Array.from({ length: togo }, (_, i) => <span key={`t${i}`} className={`sx-dot ${gold && i === 0 ? "gold" : ""}`} />)}</>
);
