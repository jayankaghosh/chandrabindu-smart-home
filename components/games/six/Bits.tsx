// Shared by the TV and the phone.
export const runs = (n: number) => `${n} ${n === 1 ? "run" : "runs"}`;
/** What each ball was, and the ones still to come. */
export const Dots = ({ marks, togo = 0 }: { marks: string[]; togo?: number }) => (
  <>{marks.map((m, i) => <span key={i} className={`sx-dot ${m === "6" ? "six" : m === "4" ? "four" : m === "W" ? "w" : ""}`}>{m === "0" ? "•" : m}</span>)}{Array.from({ length: togo }, (_, i) => <span key={`t${i}`} className="sx-dot" />)}</>
);
/** The scoreboard: black, with white figures. */
export const Board = ({ cells, big = false }: { cells: [string, string | number][]; big?: boolean }) => <div className={`sx-board ${big ? "big" : ""}`}>{cells.map(([name, n]) => <div key={name}><span>{name}</span><b>{n}</b></div>)}</div>;
