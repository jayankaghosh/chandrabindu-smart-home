"use client";

// The pieces Theatre's pages are made of. Same look and sizes as the TV app's src/drive.
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Check, ChevronLeft, ChevronRight, File, FileText, Film, Folder, Image as ImageIcon, List, Music, Play, ThumbsDown, ThumbsUp, Tv, X, type LucideIcon } from "lucide-react";
import { cardId, cardTitle, describe, type DriveCard, type Places, type Row } from "@tv/drive/library";
import { episodeCode, episodeLabel } from "@tv/drive/series";
import type { DriveKind } from "@tv/drive/titles";
import { More, scrollerOf, useSome } from "../More";
import { useLongPress } from "../useLongPress";
import { usePictures } from "./media";
import s from "./theatre.module.css";

const PALETTE = ["#4F46E5", "#0369A1", "#059669", "#E11D48", "#B45309", "#7C3AED", "#14B8A6", "#C026D3"];
/** The colour without a picture: the same title always gets the same one, on the TVs too. */
function tileColor(title: string): string {
  let h = 0;
  for (let i = 0; i < title.length; i++) h = (Math.imul(31, h) + title.charCodeAt(i)) | 0;
  return PALETTE[((h % 8) + 8) % 8];
}

const KIND_ICON: Record<DriveKind, LucideIcon> = { folder: Folder, image: ImageIcon, video: Film, audio: Music, pdf: FileText, text: FileText, other: File };
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
export const part = (n: number) => `${Math.round(Math.min(1, Math.max(0, n)) * 100)}%`;

/** The first of `urls` that loads. */
export function Picture({ urls, className, onShown }: { urls: string[]; className?: string; onShown?: (url: string | null) => void }) {
  const [failed, setFailed] = useState<string[]>([]);
  const url = urls.find((u) => !failed.includes(u)) ?? null;
  useEffect(() => { if (urls.length && !url) onShown?.(null); }, [urls.length, url, onShown]);
  return url ? <img key={url} src={url} alt="" loading="lazy" draggable={false} className={className} onLoad={() => onShown?.(url)} onError={() => setFailed((f) => [...f, url])} /> : null;
}

type CardProps = { card: DriveCard; places: Places; tall?: boolean; words?: boolean; onOpen: (c: DriveCard) => void; onHold: (c: DriveCard) => void; onAim?: (c: DriveCard) => void };

/** A standing poster, or a lying picture with its words under it. */
export const Card = memo(function Card({ card, places, tall, words, onOpen, onHold, onAim }: CardProps) {
  const urls = usePictures(card, tall ? "tall" : "lying");
  const [shown, setShown] = useState<string | null>(null);
  const d = describe(card, places);
  const canRate = card.entry.kind === "video";
  const hold = useLongPress(canRate ? () => onHold(card) : undefined);
  const Icon = card.series && !card.episode ? Tv : KIND_ICON[card.entry.kind];
  const { poster } = card.series ?? card.entry;
  // A poster carries its own title.
  const named = !words && !(tall && poster && shown && urls.slice(0, 2).includes(shown));
  return (
    <div className={s.cardBox} onMouseEnter={onAim && (() => onAim(card))} {...hold}>
      <button className={cx(s.card, tall ? s.tall : s.lying)} style={{ backgroundColor: tileColor(d.title) }} aria-label={words && d.under ? `${d.title}. ${d.under}` : d.title} data-hold={canRate || undefined} onClick={() => onOpen(card)} onFocus={onAim && (() => onAim(card))}>
        {!shown && <span className={s.tileIcon}><Icon /></span>}
        <Picture urls={urls} className={s.cover} onShown={setShown} />
        {named && <span className={cx(s.cardName, shown && s.onPicture)}>{d.title}</span>}
        {d.progress != null && <span className={cx(s.track, s.cardTrack)}><i style={{ width: part(d.progress) }} /></span>}
      </button>
      {words && <span className={s.under}><b>{d.title}</b><span>{d.under}</span></span>}
    </div>
  );
});

type Over = Omit<CardProps, "card" | "tall" | "words" | "onOpen" | "onAim">;

/** Whether a row is on screen or within one screen of it. */
function useNear(at: RefObject<HTMLElement>): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const e = at.current!;
    const eye = new IntersectionObserver((l) => setNear(l[l.length - 1].isIntersecting), { root: scrollerOf(e), rootMargin: "100%" });
    eye.observe(e);
    return () => eye.disconnect();
  }, [at]);
  return near;
}

/**
 * One row of Home, Films or Series. The arrows at its ends are for a mouse; touch scrolls it and keys move along it.
 * Away from the screen only its name is drawn: with every row's posters a phone's browser runs out of memory.
 */
export const RowView = memo(function RowView({ row, beside, onOpen, onAim, ...rest }: Over & { row: Row; /** Has the focus or is next to it: drawn even before the scrolling gets there, or held arrow keys would stop. */ beside: boolean; onOpen: (c: DriveCard, row: Row) => void; onAim: (c: DriveCard, row: Row) => void }) {
  const box = useRef<HTMLElement>(null);
  const near = useNear(box) || beside;
  const strip = useRef<HTMLDivElement>(null);
  const along = useRef(0);
  const [n, more] = useSome(24);
  const [ends, setEnds] = useState({ left: false, right: false });
  const look = useCallback(() => {
    const e = strip.current;
    if (!e) return;
    along.current = e.scrollLeft;
    setEnds({ left: e.scrollLeft > 4, right: e.scrollLeft + e.clientWidth < e.scrollWidth - 4 });
  }, []);
  useLayoutEffect(() => {
    if (near) strip.current!.scrollLeft = along.current;
    // Its focused card is gone, and keys are heard only inside Theatre.
    else if (document.activeElement === document.body) box.current!.closest<HTMLElement>("[data-theatre]")?.focus({ preventScroll: true });
  }, [near]);
  useEffect(() => {
    look();
    addEventListener("resize", look);
    return () => removeEventListener("resize", look);
  }, [look, row.cards.length, n, near]);
  const page = (dir: 1 | -1) => strip.current?.scrollBy({ left: dir * strip.current.clientWidth * 0.8, behavior: "smooth" });
  const lying = row.key === "continue";
  const open = useCallback((c: DriveCard) => onOpen(c, row), [onOpen, row]);
  const aim = useCallback((c: DriveCard) => onAim(c, row), [onAim, row]);
  return (
    <section ref={box} className={s.row} aria-label={row.label}>
      <h2>{row.label}</h2>
      {near && <>
        <div className={s.strip} ref={strip} onScroll={look}>
          {row.cards.slice(0, n).map((c) => <Card key={cardId(c)} card={c} tall={!lying} words={lying} onOpen={open} onAim={aim} {...rest} />)}
          {n < row.cards.length && <More drawn={n} onMore={more} />}
        </div>
        {ends.left && <button tabIndex={-1} aria-label={`Back along ${row.label}`} className={cx(s.pager, s.pagerLeft)} onClick={() => page(-1)}><ChevronLeft /></button>}
        {ends.right && <button tabIndex={-1} aria-label={`More of ${row.label}`} className={cx(s.pager, s.pagerRight)} onClick={() => page(1)}><ChevronRight /></button>}
      </>}
    </section>
  );
});

export function Grid({ cards, ...rest }: Over & { cards: DriveCard[]; onOpen: (c: DriveCard) => void; onAim?: (c: DriveCard) => void }) {
  const [n, more] = useSome(60);
  return (
    <div className={cx(s.cards, s.found)}>
      {cards.slice(0, n).map((c) => <Card key={cardId(c)} card={c} words {...rest} />)}
      {n < cards.length && <More drawn={n} onMore={more} />}
    </div>
  );
}

/** The card's wide picture behind a page, faded to black under the words. The last one stays until the next has loaded. */
export function Backdrop({ card, series }: { card: DriveCard | null; series?: boolean }) {
  const urls = usePictures(card, "screen");
  const id = card ? cardId(card) : "";
  const [layers, setLayers] = useState<{ id: string; url: string | null }[]>([]);
  const shown = useCallback((url: string | null) => setLayers((l) => (l[l.length - 1]?.id === id ? l : [...l.slice(-1), { id, url }])), [id]);
  return (
    <div className={s.backdrop} aria-hidden>
      {layers.map((l) => (
        <div key={l.id} className={s.layer} style={l.url ? undefined : { backgroundColor: "#0B0B0F" }}>{l.url && <img src={l.url} alt="" />}</div>
      ))}
      {/* Loads out of sight, then goes over the last one. */}
      <Picture key={id} urls={urls} className={s.preload} onShown={shown} />
      <div className={series ? s.seriesFade : s.homeFade} />
    </div>
  );
}

export function Rated({ rating }: { rating: number | undefined }) {
  return rating ? (rating > 0 ? <ThumbsUp aria-label="Liked" /> : <ThumbsDown aria-label="Disliked" />) : null;
}

export function Button({ icon: Icon, children, on, onClick, focus }: { icon?: LucideIcon; children: ReactNode; on?: boolean; onClick: () => void; focus?: boolean }) {
  return <button className={cx(s.button, on && s.buttonOn)} autoFocus={focus} onClick={onClick}>{Icon && <Icon />}<span>{children}</span></button>;
}

type MenuProps = { card: DriveCard; rating: number | undefined; onOpen: () => void; onRate: (r: 1 | -1 | 0) => void; /** Set for a film or series in Continue watching. */ onForget?: () => void; onClose: () => void };
/** Hold or right-click a film, series or episode: play it, or say whether you like it. */
export function CardMenu({ card, rating, onOpen, onRate, onForget, onClose }: MenuProps) {
  const { series, episode, wanted, entry } = card;
  const info = episode ? `${episodeCode(episode)}, ${episodeLabel(episode)}` : wanted ? entry.description : null;
  const whole = series && !episode;
  // The release of the hold that opened this mustn't close it.
  const born = useRef(Date.now());
  return (
    <div className={s.scrim} data-dialog onClick={(e) => e.target === e.currentTarget && Date.now() - born.current > 400 && onClose()}>
      <div className={s.dialog} role="dialog" aria-label={cardTitle(card)}>
        <h2>{cardTitle(card)}</h2>
        {info && <p>{info}</p>}
        {!wanted && <Button focus icon={whole ? List : Play} onClick={onOpen}>{whole ? "Seasons and episodes" : "Play"}</Button>}
        <Button focus={wanted} icon={ThumbsUp} on={rating === 1} onClick={() => onRate(rating === 1 ? 0 : 1)}>{rating === 1 ? "You like this. Take it back" : "Like"}</Button>
        <Button icon={ThumbsDown} on={rating === -1} onClick={() => onRate(rating === -1 ? 0 : -1)}>{rating === -1 ? "Not for you. Take it back" : wanted ? "Not for me" : "Dislike"}</Button>
        {onForget && <Button icon={X} onClick={onForget}>Remove from Continue watching</Button>}
        <Button onClick={onClose}>Close</Button>
      </div>
    </div>
  );
}

export const Seen = () => <Check aria-label="Watched" className={s.seen} />;
