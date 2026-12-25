"use client";

// Theatre: the TV app's Drive in the browser, full screen and always dark. A menu at the edge, one page beside it, and the same
// player. Works with a mouse, touch, or the arrow keys. Uploading, moving and sharing files stay in the Drive section.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, FileText, Film, HardDrive, House, Image as ImageIcon, Lightbulb, Loader2, Music, RefreshCw, Search as SearchIcon, Sparkles, Tv, Video, X, type LucideIcon } from "lucide-react";
import { cardId, describe, fileCards, filesOf, findCards, foundText, pageRows, pickIn, type DriveCard, type Places, type Row } from "@tv/drive/library";
import { formatSeries } from "@tv/drive/resume";
import { episodeTitle, nextEpisode, type Episode, type FilmTitle, type Series } from "@tv/drive/series";
import { nextInRow, titleOf, type DriveEntry } from "@tv/drive/titles";
import type { Room } from "@/lib/types";
import type { DeviceStatusState } from "../useHomeData";
import LanOnly from "../drive/LanOnly";
import DriveViewer from "../drive/DriveViewer";
import { DriveError, fileUrl } from "../drive/driveApi";
import { moveFocus, type Way } from "./keys";
import { fileKey, go, leave, readPlace, swap, theatreUrl, up, type TheatrePage } from "../pages";
import { usePageTitle } from "../pageTitle";
import { forgetFolders, readPlaces, savePlace, syncPlaces, useDrive, useTaste } from "./media";
import { Backdrop, Button, CardMenu, cx, Grid, Rated, RowView, type Shape } from "./parts";
import Player from "./Player";
import SeriesPage from "./SeriesPage";
import s from "./theatre.module.css";

export type House = { rooms: Room[]; statusByDevice: Record<string, DeviceStatusState>; favourites: Set<string>; locked: boolean; sendCommand: (deviceId: string, code: string, value: unknown) => void };
type Page = Exclude<TheatrePage, "show" | "play" | "photo" | "file">;
type Playing = { entry: DriveEntry; title: FilmTitle; row: DriveEntry[]; series?: Series; startAtMs: number | null };

const SHAPES: Partial<Record<Page, Shape>> = { videos: "found", photos: "pictures", files: "pictures", music: "covers" };
const filmTitle = (e: DriveEntry): FilmTitle => ({ name: titleOf(e), description: e.description });

export default function Theatre({ username, house, onClose }: { username: string; house: House; onClose: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const { drive, error, retry, askAi } = useDrive();
  const { taste, rate } = useTaste();
  // The address says which page shows, and the key of the film, series, photo or file (`v`) that is open over it.
  const place = readPlace(usePathname());
  const at: TheatrePage = place?.k === "theatre" ? place.page : "home";
  const v = useSearchParams().get("v") ?? "";
  const under = useRef<Page>("home");
  if (at !== "show" && at !== "play" && at !== "photo" && at !== "file") under.current = at;
  const page = under.current;
  const [q, setQ] = useState("");
  const [asking, setAsking] = useState(false);
  const [places, setPlaces] = useState<Places>(() => readPlaces(username));
  const [aim, setAim] = useState<{ row: string; path: string; series?: string } | null>(null);
  const [settled, setSettled] = useState(aim);
  const [held, setHeld] = useState<{ card: DriveCard; from: HTMLElement | null } | null>(null);
  /** The files beside the one opened, for next and previous, and where a film was told to start. */
  const opened = useRef<{ row: DriveEntry[]; path: string; startAtMs: number | null }>({ row: [], path: "", startAtMs: null });
  const lastPlayed = useRef<string | null>(null);
  /** The places from this person's other devices have been asked for, so a film opened by its address knows where to resume. */
  const [synced, setSynced] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const say = useCallback((t: string) => setToast(t), []);

  useEffect(() => forgetFolders, []);
  // What was watched on another device: now, when a player closes, and on coming back to this tab.
  const refresh = useCallback(() => syncPlaces(username).then((p) => { setPlaces(p); }), [username]);
  useEffect(() => {
    refresh().catch(() => {}).then(() => setSynced(true));
    const seen = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, [refresh]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(t);
  }, [toast]);
  // The page behind mustn't scroll.
  useEffect(() => {
    const was = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = was; };
  }, []);
  // The words and the picture follow only once the pointer or focus settles.
  useEffect(() => {
    const t = setTimeout(() => setSettled(aim), 300);
    return () => clearTimeout(t);
  }, [aim]);

  const rows = useMemo(() => (drive && (page === "home" || page === "films" || page === "series") ? pageRows(page, drive.library, places, taste) : null), [drive, page, places, taste]);
  const hero = useMemo(() => pickIn(rows ?? [], settled)?.card ?? null, [rows, settled]);
  const cards = useMemo((): DriveCard[] => {
    if (!drive) return [];
    if (page === "search") return findCards(q, drive.library, drive);
    if (page === "videos") return fileCards([...drive.library.others].sort((a, b) => b.mtime - a.mtime));
    return page === "photos" ? fileCards(drive.image) : page === "music" ? fileCards(drive.audio) : page === "files" ? fileCards(drive.text) : [];
  }, [drive, page, q]);
  const menu = useMemo(() => {
    const items: ({ key: Page; label: string; icon: LucideIcon } | false)[] = [
      { key: "search", label: "Search", icon: SearchIcon },
      { key: "home", label: "Home", icon: House },
      !!drive?.library.plain.length && { key: "films", label: "Films", icon: Film },
      !!drive?.library.series.length && { key: "series", label: "Series", icon: Tv },
      !!drive?.library.others.length && { key: "videos", label: "Videos", icon: Video },
      !!drive?.image.length && { key: "photos", label: "Photos", icon: ImageIcon },
      !!drive?.audio.length && { key: "music", label: "Music", icon: Music },
      !!drive?.text.length && { key: "files", label: "Text files", icon: FileText },
    ];
    return items.filter((i) => i !== false);
  }, [drive]);

  const series = useMemo(() => (at === "show" && drive?.library.series.find((x) => fileKey(x.id) === v)) || null, [at, v, drive]);
  const playing = useMemo((): Playing | null => {
    if (at !== "play" || !drive || !synced) return null;
    const { row, path, startAtMs } = opened.current;
    for (const sr of drive.library.series) {
      const ep = sr.episodes.find((e) => fileKey(e.entry.path) === v);
      if (ep) return { entry: ep.entry, title: episodeTitle(sr, ep), row: [], series: sr, startAtMs: path === ep.entry.path ? startAtMs : null };
    }
    const entry = [...drive.library.plain, ...drive.library.others].find((e) => fileKey(e.path) === v);
    return entry ? { entry, title: filmTitle(entry), row: row.some((e) => e.path === entry.path) ? row : [entry], startAtMs: null } : null;
  }, [at, v, drive, synced]);
  if (playing) lastPlayed.current = playing.entry.path;
  const photo = useMemo(() => {
    if (at !== "photo" || !drive) return null;
    const row = opened.current.row.some((e) => fileKey(e.path) === v) ? opened.current.row : drive.image;
    const i = row.findIndex((e) => fileKey(e.path) === v);
    return i < 0 ? null : { row, i };
  }, [at, v, drive]);
  const file = useMemo(() => (at === "file" && drive ? [...drive.text, ...drive.audio].find((e) => fileKey(e.path) === v) ?? null : null), [at, v, drive]);
  // An address for something no longer on the drive.
  const gone = !!drive && ((at === "show" && !series) || (at === "play" && synced && !playing) || (at === "photo" && !photo) || (at === "file" && !file));
  useEffect(() => {
    if (!gone) return;
    say("That isn't on the drive any more");
    swap(theatreUrl(page));
  }, [gone, say, page]);
  // The player saves its place as it goes; the rows then show it.
  const inPlayer = at === "play";
  const shot = photo?.row[photo.i];
  const viewed = file ?? shot;
  const watching = playing && [playing.title.name, playing.title.episode?.code].filter(Boolean).join(" ");
  usePageTitle(watching ?? series?.title ?? (viewed ? titleOf(viewed) : page === "home" ? "Theatre" : menu.find((m) => m.key === page)?.label ?? "Theatre"));
  useEffect(() => {
    if (inPlayer) return () => { setPlaces(readPlaces(username)); refresh().catch(() => {}); };
  }, [inPlayer, username, refresh]);

  const openFile = (to: "play" | "photo" | "file", path: string, row: DriveEntry[] = [], startAtMs: number | null = null) => {
    opened.current = { row, path, startAtMs };
    go(theatreUrl(to, path));
  };
  const open = useCallback((card: DriveCard, row: DriveCard[]) => {
    const { entry, series: sr, episode } = card;
    if (card.wanted) say("Not on the drive yet");
    else if (sr && episode) openFile("play", episode.entry.path);
    else if (sr) {
      refresh();
      go(theatreUrl("show", sr.id));
    }
    else if (entry.kind === "video") {
      const from = location.href;
      // Unless they have gone elsewhere meanwhile.
      refresh().catch(() => {}).then(() => { if (location.href === from) openFile("play", entry.path, filesOf(row)); });
    }
    else if (entry.kind === "image") openFile("photo", entry.path, filesOf(row).filter((e) => e.kind === "image"));
    else openFile("file", entry.path);
  }, [say, refresh]);
  const openInRow = useCallback((c: DriveCard, row: Row) => open(c, row.cards), [open]);
  const openInPage = useCallback((c: DriveCard) => open(c, cards), [open, cards]);
  const aimAt = useCallback((c: DriveCard, row: Row) => setAim({ row: row.key, path: cardId(c), series: c.series?.id }), []);
  const hold = useCallback((card: DriveCard) => {
    // Someone's own videos are nothing to suggest from.
    if (!drive?.library.others.includes(card.entry)) setHeld({ card, from: document.activeElement as HTMLElement | null });
  }, [drive]);
  const unhold = () => {
    held?.from?.focus({ preventScroll: true });
    setHeld(null);
  };
  const onRate = (id: string, r: 1 | -1 | 0) =>
    rate(id, r).then(() => say(r > 0 ? "Liked" : r < 0 ? "You will see less like this" : "Taken back"), () => say("That couldn't be saved. Try again."));

  const show = (p: Page) => {
    go(theatreUrl(p));
    setQ("");
  };
  useEffect(() => {
    setAim(null);
    setSettled(null);
  }, [page]);
  const close = () => leave(theatreUrl(page));
  const back = () => {
    if (held) unhold();
    else if (photo || series) close();
    else if (page !== "home") up("/theatre");
    else onClose();
  };

  const turn = (by: 1 | -1) => {
    const e = photo?.row[photo.i + by];
    if (e) swap(theatreUrl("photo", e.path));
  };

  // Enter opens on release, as holding it opens the card's menu. The player has keys of its own, and so has a file's sheet.
  const enter = useRef<{ el: HTMLElement; held: boolean } | null>(null);
  const keys = (e: React.KeyboardEvent) => {
    if (playing || file) return;
    const el = e.target as HTMLElement;
    const typing = el instanceof HTMLInputElement;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      back();
    } else if (photo) {
      const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (by) turn(by);
    } else if (e.key.startsWith("Arrow") && !(typing && el.value && (e.key === "ArrowLeft" || (e.key === "ArrowRight" && el.selectionStart !== el.value.length)))) {
      if (moveFocus(root.current!, e.key as Way)) e.preventDefault();
    } else if (e.key === "Enter" && el.dataset.hold !== undefined) {
      e.preventDefault();
      if (!e.repeat) enter.current = { el, held: false };
      else if (enter.current && !enter.current.held) {
        enter.current.held = true;
        el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
      }
    } else if (e.key === "Enter" && e.repeat) e.preventDefault();
  };
  const keyUp = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter" || !enter.current) return;
    const { el, held: was } = enter.current;
    enter.current = null;
    if (!was) el.click();
  };
  // Keys are heard only while the focus is inside.
  useEffect(() => {
    const t = setTimeout(() => { if (!root.current?.contains(document.activeElement)) root.current?.focus({ preventScroll: true }); }, 50);
    return () => clearTimeout(t);
  }, [page, playing, series, held, photo, file, drive]);

  const searchWithAi = () => {
    if (asking) return;
    setAsking(true);
    askAi(q)
      .then((f) => say(foundText(f)), (e) => say(e instanceof DriveError ? e.message : "The hub isn't answering"))
      .finally(() => setAsking(false));
  };

  const about = hero && describe(hero, places);
  const rating = hero ? taste.ratings[cardId(hero)] : undefined;

  const body = () => {
    if (error?.lanOnly) return <div className={s.center}><LanOnly lanUrl={error.lanUrl} href={error.lanUrl ?? undefined} /></div>;
    if (error)
      return (
        <div className={s.center}>
          <HardDrive />
          <p>{error.notConnected ? "The drive isn't connected" : error.message}</p>
          <Button icon={RefreshCw} focus onClick={() => { retry(); refresh(); }}>Retry</Button>
        </div>
      );
    if (!drive || at === "play") return <div className={s.center}><Loader2 className="animate-spin" aria-label="Loading" /></div>;
    if (rows) {
      if (!hero || !about) return <div className={s.center}><Film /><h2>No films yet</h2><p>Films and series added to the drive show here.</p></div>;
      return (
        <div className={s.home}>
          <Backdrop card={hero} />
          <div className={s.hero}>
            <h1>{about.title}</h1>
            <p className={s.info}>{about.info}</p>
            {about.about && <p className={s.heroAbout}>{about.about}</p>}
            <p className={s.hint}>
              <Rated rating={rating} />
              {hero.wanted ? "Hold or right-click it if this is not for you" : rating ? (rating > 0 ? "You like this" : "Not for you") : "Hold or right-click a card to like or dislike"}
            </p>
          </div>
          <div className={s.rows} key={page}>
            {rows.map((r) => <RowView key={r.key} row={r} places={places} onOpen={openInRow} onHold={hold} onAim={aimAt} />)}
          </div>
        </div>
      );
    }
    if (page === "search")
      return (
        <div className={cx(s.page, s.search)}>
          <div className={s.searchLeft}>
            <h1>Search</h1>
            <input className={s.query} autoFocus value={q} maxLength={40} onChange={(e) => setQ(e.target.value)} placeholder="Title, genre or year" aria-label="Search the drive" autoComplete="off" spellCheck={false} />
            {q.trim() && (
              <button className={cx(s.button, s.ai)} aria-busy={asking} onClick={searchWithAi}>
                {asking ? <Loader2 className="animate-spin" /> : <Sparkles />}<span>{asking ? "Searching…" : "Search with AI"}</span>
              </button>
            )}
          </div>
          <div className={s.scroll}>{cards.length ? <Grid cards={cards} shape="found" places={places} onOpen={openInPage} onHold={hold} /> : <p className={s.none}>Nothing on the drive matches that</p>}</div>
        </div>
      );
    return (
      <div className={s.page}>
        <header><h1>{menu.find((m) => m.key === page)?.label}</h1><span>{cards.length}</span></header>
        <div className={s.scroll}><Grid key={page} cards={cards} shape={SHAPES[page]!} places={places} onOpen={openInPage} onHold={hold} /></div>
      </div>
    );
  };

  return createPortal(
    <div ref={root} className={cx(s.root, "dark")} tabIndex={-1} role="dialog" aria-label="Theatre" data-theatre onKeyDown={keys} onKeyUp={keyUp}>
      {playing ? (
        <Player
          {...playing}
          username={username}
          house={house}
          ratings={taste.ratings}
          rateId={(e) => (playing.series ? playing.series.id : drive?.library.others.some((o) => o.path === e.path) ? null : e.path)}
          onRate={onRate}
          onNext={(e) => {
            if (playing.series) {
              const n = nextEpisode(playing.series, e.path);
              return n && { entry: n.entry, title: episodeTitle(playing.series, n), startAtMs: null };
            }
            const n = nextInRow(playing.row, e.path);
            return n && { entry: n, title: filmTitle(n), startAtMs: null };
          }}
          onProgress={(e, pos, dur) => {
            if (playing.series) savePlace(username, "series", playing.series.id, formatSeries({ path: e.path, pos, dur, at: Date.now() }));
          }}
          onTurn={(e) => swap(theatreUrl("play", e.path))}
          onClose={close}
        />
      ) : series ? (
        <SeriesPage key={series.id} series={series} at={lastPlayed.current} places={places} ratings={taste.ratings} onPlay={(ep, from) => openFile("play", ep.entry.path, [], from)} onHold={hold} onRate={onRate} onClose={close} />
      ) : (
        <>
          {body()}
          <nav className={s.menu} data-menu aria-label="Theatre">
            <button className={s.mark} aria-label="Home Control or Drive" onClick={() => go("/")}><img src="/logo.png" alt="" /><span>Theatre</span></button>
            {menu.map(({ key, label, icon: Icon }) => (
              <button key={key} className={cx(s.item, key === page && s.here)} aria-current={key === page ? "page" : undefined} aria-label={label} onClick={() => show(key)}><Icon /><span>{label}</span></button>
            ))}
            <button className={s.item} aria-label="All files" onClick={() => go("/drive")}><HardDrive /><span>All files</span></button>
            <button className={cx(s.item, s.foot)} aria-label="Home Control" onClick={onClose}><Lightbulb /><span>Home Control</span></button>
          </nav>
        </>
      )}
      {held && !playing && (
        <CardMenu
          card={held.card}
          rating={taste.ratings[cardId(held.card)]}
          onClose={unhold}
          onRate={(r) => { onRate(cardId(held.card), r); unhold(); }}
          onOpen={() => { setHeld(null); open(held.card, [held.card]); }}
        />
      )}
      {photo && shot && (
        <div className={s.photo} data-dialog>
          <img src={fileUrl(shot.path)} alt={shot.name} />
          <button className={s.photoClose} aria-label="Close" onClick={close}><X /></button>
          {photo.i > 0 && <button className={s.photoLeft} aria-label="Previous photo" onClick={() => turn(-1)}><ArrowLeft /></button>}
          {photo.i < photo.row.length - 1 && <button className={s.photoRight} aria-label="Next photo" onClick={() => turn(1)}><ArrowRight /></button>}
        </div>
      )}
      {file && <DriveViewer entry={{ owner: "house", ...file }} onClose={close} />}
      {toast && <div className={s.toast} role="status">{toast}</div>}
    </div>,
    document.body,
  );
}
