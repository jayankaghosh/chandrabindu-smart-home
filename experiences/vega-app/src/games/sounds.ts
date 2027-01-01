// The sounds of Game Nights: small files from the hub, kept ready, and a tune that goes round.
import {AudioContentType, AudioPlayer, AudioUsageType} from '@amazon-devices/react-native-w3cmedia';
import type {FromTv} from '../../../../lib/tvScreens/talk';

/** As many as a game has. */
const MOST = 14;
const FADE_MS = 400;

type Beep = {player: AudioPlayer; ready: Promise<void>};
const open = async (player: AudioPlayer, src: string) => {
  await player.initialize();
  player.autoplay = false;
  player.src = src;
  player.load();
};
const drop = (p: AudioPlayer) => {
  try {
    p.pause();
  } catch {
    // It never started.
  }
  p.deinitialize().catch(() => {});
};

/** `silent`: for trying a build out at night. */
export function createSounds(address: string, silent = false) {
  const beeps = new Map<string, Beep>();
  const waits = new Set<ReturnType<typeof setTimeout>>();
  let tune: {src: string; player: AudioPlayer; loud: number; want: number; fade: ReturnType<typeof setInterval> | null} | null = null;
  let over = false;

  const beep = (src: string): Beep => {
    let b = beeps.get(src);
    if (b) beeps.delete(src);
    else {
      const player = new AudioPlayer(AudioContentType.CONTENT_TYPE_SONIFICATION, AudioUsageType.USAGE_GAME);
      b = {
        player,
        ready: open(player, address + src).catch(() => {
          // Asked for again the next time.
          if (beeps.get(src)?.player === player) beeps.delete(src);
          drop(player);
        }),
      };
    }
    beeps.set(src, b);
    for (const [old, x] of beeps) {
      if (beeps.size <= MOST) break;
      beeps.delete(old);
      x.ready.then(() => drop(x.player));
    }
    return b;
  };
  const stopTune = () => {
    if (!tune) return;
    if (tune.fade) clearInterval(tune.fade);
    drop(tune.player);
    tune = null;
  };
  const fade = () => {
    const t = tune!;
    if (t.fade) clearInterval(t.fade);
    const from = t.loud, since = Date.now();
    t.fade = setInterval(() => {
      const k = Math.min(1, (Date.now() - since) / FADE_MS);
      t.player.volume = t.loud = from + (t.want - from) * k;
      if (k < 1) return;
      clearInterval(t.fade!);
      t.fade = null;
      if (t.want === 0) t.player.pause();
    }, 50);
  };
  const music = (m: NonNullable<FromTv['music']>) => {
    if (tune?.src === m.src) {
      const slept = tune.want === 0;
      tune.want = m.loud;
      if (slept && m.loud) void tune.player.play();
      return fade();
    }
    stopTune();
    const player = new AudioPlayer(AudioContentType.CONTENT_TYPE_MUSIC, AudioUsageType.USAGE_GAME);
    const t = (tune = {src: m.src, player, loud: 0, want: m.loud, fade: null});
    open(player, address + m.src)
      .then(() => {
        if (tune !== t || over) return drop(player);
        player.loop = true;
        player.volume = 0;
        if (t.want) void player.play();
        fade();
      })
      .catch(() => {});
  };

  return {
    hear(m: FromTv) {
      if (silent || over) return;
      if (m.quiet) {
        waits.forEach(clearTimeout);
        waits.clear();
        beeps.forEach(b => b.ready.then(() => b.player.pause()).catch(() => {}));
      }
      m.play?.forEach(({src, in: ms}) => {
        const b = beep(src);
        const w = setTimeout(() => {
          waits.delete(w);
          b.ready
            .then(() => {
              if (over) return;
              b.player.currentTime = 0;
              return b.player.play();
            })
            .catch(() => {});
        }, ms);
        waits.add(w);
      });
      if (m.music === null) stopTune();
      else if (m.music) music(m.music);
    },
    close() {
      over = true;
      waits.forEach(clearTimeout);
      beeps.forEach(b => b.ready.then(() => drop(b.player)));
      beeps.clear();
      stopTune();
    },
  };
}
