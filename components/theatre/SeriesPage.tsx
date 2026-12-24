"use client";

// A series: what it's about, Resume and the seasons on the left, every episode in one list on the right. A season scrolls the
// list, and the list moves the season along. Same as the TV app's SeriesScreen.
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronRight, Play, ThumbsDown, ThumbsUp } from "lucide-react";
import { seriesCards, type DriveCard, type Places } from "@tv/drive/library";
import { isFinished, parseResume, parseSeries, seriesResume, shouldOffer, timeLeft } from "@tv/drive/resume";
import { episodeCode, episodeLabel, seasonLabel, seasonsOf, seriesInfo, type Episode, type Series } from "@tv/drive/series";
import { thumbUrl } from "../drive/driveApi";
import { useLongPress } from "../useLongPress";
import { Backdrop, cx, part, Picture, Rated, Seen } from "./parts";
import s from "./theatre.module.css";

const watched = (saved: string | undefined) => {
  const r = parseResume(saved);
  return !!r && isFinished(r);
};

function EpisodeRow({ ep, saved, rating, onPlay, onHold }: { ep: Episode; saved: string | undefined; rating: number | undefined; onPlay: () => void; onHold: () => void }) {
  const r = parseResume(saved);
  const at = r && shouldOffer(r.pos, r.dur) ? r : null;
  const hold = useLongPress(onHold);
  return (
    <div {...hold} data-episode={ep.entry.path}>
      <button className={s.episode} data-hold onClick={onPlay}>
        <span className={s.still}>
          <Picture urls={[thumbUrl(ep.entry.path)]} className={s.cover} />
          <span className={s.go}><Play /></span>
          {at && <span className={cx(s.track, s.cardTrack)}><i style={{ width: part(at.pos / at.dur) }} /></span>}
        </span>
        <span className={s.words}>
          <span className={s.wordsHead}>
            <b>{`${ep.number}. ${episodeLabel(ep)}`}</b>
            <Rated rating={rating} />
            {at ? <i>{timeLeft(at.pos, at.dur)}</i> : watched(saved) && <Seen />}
          </span>
          {ep.description && <span className={s.what}>{ep.description}</span>}
        </span>
      </button>
    </div>
  );
}

type Props = {
  series: Series;
  places: Places;
  ratings: Record<string, number>;
  /** The episode watched last, to come back to. */
  at: string | null;
  onPlay: (ep: Episode, startAtMs: number | null) => void;
  onHold: (card: DriveCard) => void;
  onRate: (id: string, rating: 1 | -1 | 0) => void;
  onClose: () => void;
};

export default function SeriesPage({ series, places, ratings, at, onPlay, onHold, onRate, onClose }: Props) {
  const progress = parseSeries(places.series[series.id]);
  const resume = seriesResume(series, progress);
  const main = resume?.episode ?? series.episodes[0];
  const now = progress && resume && resume.at > 0 ? progress : null;
  const [card] = useState(() => seriesCards([series])[0]);
  const first = series.episodes.find((e) => e.entry.path === at) ?? main;
  const [season, setSeason] = useState(first.season);
  const list = useRef<HTMLDivElement>(null);
  const seasons = seasonsOf(series);
  const rating = ratings[series.id];

  const goTo = (ep: Episode, smooth: boolean) => {
    const row = list.current?.querySelector(`[data-episode="${CSS.escape(ep.entry.path)}"]`);
    row?.scrollIntoView({ block: "start", behavior: smooth ? "smooth" : "auto" });
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (first !== series.episodes[0]) goTo(first, false); }, []);

  // The season of the episode at the top of the list.
  const follow = () => {
    const box = list.current;
    if (!box) return;
    const rows = [...box.querySelectorAll<HTMLElement>("[data-episode]")];
    const end = box.scrollTop + box.clientHeight >= box.scrollHeight - 4;
    const top = box.getBoundingClientRect().top + box.clientHeight * 0.3;
    const i = end ? rows.length - 1 : rows.findIndex((r) => r.getBoundingClientRect().bottom > top);
    if (i >= 0) setSeason(series.episodes[i].season);
  };

  return (
    <div className={s.series}>
      <Backdrop card={card} series />
      <div className={s.side}>
        <button className={s.back} onClick={onClose}><ArrowLeft /> Back</button>
        <h1>{series.title}</h1>
        <p className={s.info}>{[series.year, seriesInfo(series)].filter(Boolean).join("  ·  ")}</p>
        {series.description && <p className={s.about}>{series.description}</p>}
        <button className={s.resume} autoFocus onClick={() => onPlay(main, resume?.at ?? 0)}>
          <Play />
          <span>
            <b>{`${now ? "Resume" : "Play"} ${episodeCode(main)}`}</b>
            <small>{[episodeLabel(main), now && timeLeft(now.pos, now.dur)].filter(Boolean).join("  ·  ")}</small>
            {now && <span className={s.track}><i style={{ width: part(now.pos / now.dur) }} /></span>}
          </span>
        </button>
        <div className={s.rates}>
          <button className={cx(s.rate, rating === 1 && s.sel)} aria-pressed={rating === 1} onClick={() => onRate(series.id, rating === 1 ? 0 : 1)}><ThumbsUp />{rating === 1 ? "Liked" : "Like"}</button>
          <button className={cx(s.rate, rating === -1 && s.sel)} aria-pressed={rating === -1} onClick={() => onRate(series.id, rating === -1 ? 0 : -1)}><ThumbsDown />{rating === -1 ? "Disliked" : "Dislike"}</button>
        </div>
        <div className={s.seasons}>
          {seasons.map((n) => {
            const eps = series.episodes.filter((e) => e.season === n);
            const seen = eps.filter((e) => watched(places.films[e.entry.path])).length;
            return (
              <button key={n} className={cx(s.season, n === season && s.sel)} aria-pressed={n === season} onClick={() => goTo(resume?.episode.season === n ? resume.episode : eps[0], true)}>
                <span><b>{seasonLabel(n)}</b><small>{seen ? `${seen} of ${eps.length} watched` : `${eps.length} episode${eps.length === 1 ? "" : "s"}`}</small></span>
                {n === season && <ChevronRight />}
              </button>
            );
          })}
        </div>
      </div>
      <div className={s.episodes} ref={list} onScroll={follow}>
        {series.episodes.map((ep) => (
          <EpisodeRow key={ep.entry.path} ep={ep} saved={places.films[ep.entry.path]} rating={ratings[ep.entry.path]} onPlay={() => onPlay(ep, null)} onHold={() => onHold({ entry: ep.entry, series, episode: ep })} />
        ))}
      </div>
    </div>
  );
}
