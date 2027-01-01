// The cards, drawn here rather than kept as 108 pictures. Every colour has its own mark, so it is never only the colour that tells.
export const COLOUR: Record<string, string> = { r: "Red", y: "Yellow", g: "Green", b: "Blue" };
const SIGN: Record<string, string> = { s: "Skip", r: "Reverse", d: "Draw two" };
export const cardName = (card: string) => (card === "w" ? "a Wild" : card === "wf" ? "a Wild draw four" : `a ${COLOUR[card[0]].toLowerCase()} ${SIGN[card[1]] ?? card[1]}`);

/** On an 80 x 80 square. */
function Shape({ c }: { c: string }) {
  if (c === "r") return <path d="M40 76C20 58 2 46 2 26 2 12 12 4 22 4c9 0 15 6 18 12 3-6 9-12 18-12 10 0 20 8 20 22 0 20-18 32-38 50z" />;
  if (c === "y") return <path d="M40 5l11 20 23 4-16 17 3 24-21-10-21 10 3-24L6 29l23-4z" stroke="currentColor" strokeWidth="7" strokeLinejoin="round" />;
  if (c === "g") return <><circle cx="22" cy="22" r="21" /><circle cx="58" cy="22" r="21" /><circle cx="22" cy="58" r="21" /><circle cx="58" cy="58" r="21" /><path d="M20 20h40v40H20z" /></>;
  return <path d="M40 0c7 18 32 28 32 49a32 31 0 0 1-64 0C8 28 33 18 40 0z" />;
}
export const Mark = ({ c, z, className = "" }: { c: string; z: number; className?: string }) => <svg viewBox="0 0 80 80" width={z} height={z} fill="currentColor" className={className} aria-hidden style={{ flex: "none" }}><Shape c={c} /></svg>;

const FOUR = [["r", 14, 34], ["y", 52, 34], ["g", 14, 72], ["b", 52, 72]] as const;
const Four = () => <>{FOUR.map(([c, x, y]) => <g key={c} className={`un-${c}`} transform={`translate(${x} ${y}) scale(0.425)`} fill="var(--c)" color="var(--c)"><Shape c={c} /></g>)}</>;

/** Drawn to the width it is given. "back" is the back of a card. */
export function Card({ card, w, className = "", style }: { card: string; w?: number; className?: string; style?: React.CSSProperties }) {
  const [c, v] = card, wild = c === "w" || card === "back", y = c === "b" ? 78 : c === "r" ? 66 : 71;
  const corner = v === "d" ? "+2" : /\d/.test(v) ? v : null;
  return (
    <svg viewBox="0 0 100 140" width={w} className={`un-card ${wild ? "un-w" : `un-${c}`} ${className}`} style={style} role="img" aria-label={card === "back" ? "The draw pile" : cardName(card)}>
      <rect width="100" height="140" rx="14" fill="#fff8e4" />
      <rect x="6" y="6" width="88" height="128" rx="9" fill="var(--c)" />
      <path d="M15 6h37L6 78V15a9 9 0 0 1 9-9z" fill="#fff" opacity="0.2" />
      {wild ? (
        card === "back" ? <><circle cx="50" cy="70" r="30" fill="#ffc400" /><circle cx="40" cy="64" r="4.5" fill="#2b1048" /><circle cx="60" cy="64" r="4.5" fill="#2b1048" /><path d="M36 76a15 13 0 0 0 28 0" fill="none" stroke="#2b1048" strokeWidth="4.5" strokeLinecap="round" /></>
          : <><Four />{card === "wf" && <><rect x="20" y="51" width="60" height="38" rx="19" fill="#fff8e4" /><text x="49" y="82" fontSize="35">+4</text></>}</>
      ) : (
        <>
          <g transform="translate(12 32) scale(0.95)" fill="#fff8e4" color="#fff8e4"><Shape c={c} /></g>
          {v === "s" ? <path d={`M34 ${y}a16 16 0 1 0 32 0a16 16 0 1 0 -32 0M39 ${y + 11}L61 ${y - 11}`} fill="none" stroke="#2b1048" strokeWidth="7" />
            : v === "r" ? <path d={`M34 ${y - 8}h28m-9-9l9 9l-9 9M66 ${y + 9}h-28m9-9l-9 9l9 9`} fill="none" stroke="#2b1048" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
            : <text x="50" y={y + 16} fontSize={v === "d" ? 38 : 48}>{v === "d" ? "+2" : v}</text>}
          {(v === "6" || v === "9") && <path d={`M40 ${y + 22}h20`} stroke="#2b1048" strokeWidth="4" strokeLinecap="round" />}
          {corner && <text x="20" y="28" fontSize="20" className="corner">{corner}</text>}
        </>
      )}
    </svg>
  );
}

export interface Last { by: string; what: string; card?: string; colour?: string; hit?: string; took?: number }
export interface Seat { id: string; n: number; uno: boolean; wins: number }
export const cards = (n: number) => `${n} ${n === 1 ? "card" : "cards"}`;

/** Cards coming to someone, one at a time. */
export interface Taking { id: string; left: number; of: number }
/** What may go on the top card, for people who only watch. */
export const wanted = (top: string, colour: string) => [COLOUR[colour].toLowerCase(), ...(top[0] === "w" ? [] : [/\d/.test(top[1]) ? `a ${top[1]}` : `a ${SIGN[top[1]]}`])].join(", ") + " or a Wild";

/** What just happened, in a line and what came of it. */
export function told(l: Last | null, name: (id: string) => string): [string, string] {
  if (!l) return ["Play on", ""];
  const by = name(l.by), whom = l.hit ? name(l.hit) : "", s = whom === "You" ? "" : "s";
  const hit = whom && `${whom} ${l.took === undefined ? "" : `take${s} ${l.took} and `}miss${s && "es"} a turn`;
  switch (l.what) {
    case "deal": return [`The first card is ${cardName(l.card!)}`, hit || (l.card![1] === "r" ? "So it starts the other way round" : "Off we go")];
    case "play": return [`${by} played ${cardName(l.card!)}`, [l.card![0] === "w" ? `It's ${COLOUR[l.colour!].toLowerCase()} now` : "", hit || (l.card![1] === "r" && l.card![0] !== "w" ? "Back the other way" : "")].filter(Boolean).join(". ")];
    case "draw": return l.took ? [`${by} drew a card`, ""] : [`${by} had nothing to draw`, "Every other card is in someone's hand"];
    case "keep": return [`${by} kept that card`, ""];
    case "slept": return [`${by} ran out of time`, l.took ? "One card drawn for them" : ""];
    default: return [`${by} caught ${s ? whom : "you"}!`, `Nobody heard "Uno", so that's ${l.took} more cards`];
  }
}
