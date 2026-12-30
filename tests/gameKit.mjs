// A room for testing one game's rules without the real one: the same calls, with a clock the test moves by hand.
export function kit(game, players, { last, how, used = [], random = Math.random } = {}) {
  let time = 1_000_000;
  const k = {
    players: [...players], clock: null, done: false, blinks: 0, dropped: [], used, state: undefined,
    ctx: {
      get players() { return k.players; },
      name: (id) => id.toUpperCase(),
      after: (ms, type) => { k.clock = { at: time + ms, ms, type }; },
      stop: () => { k.clock = null; },
      finish: () => { k.clock = null; k.done = true; },
      now: () => time,
      drop: (p) => k.dropped.push(p),
      record: () => k.record ?? null,
      keep: (r) => { k.record = r; },
      used: () => k.used,
      use: (list) => { k.used = list; },
      random,
      shuffle: (list) => { const l = [...list]; for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; },
      blink: () => k.blinks++,
    },
    tap: (id, type, data) => game.act(k.state, { by: "player", id, type, data }, k.ctx),
    host: (type, data) => game.act(k.state, { by: "host", type, data }, k.ctx),
    wait: (ms) => { time += ms; },
    /** The game's clock runs out. */
    ring: () => { const c = k.clock; if (!c) throw new Error("no clock is running"); time = c.at; k.clock = null; game.act(k.state, { by: "clock", type: c.type }, k.ctx); },
    back: (ms) => { time += ms; game.act(k.state, { by: "back", ms }, k.ctx); },
    leave: (id) => { k.players = k.players.filter((p) => p !== id); game.act(k.state, { by: "gone", id }, k.ctx); },
    come: (id) => { k.players = [...k.players, id]; game.act(k.state, { by: "come", id }, k.ctx); },
    tv: () => JSON.parse(JSON.stringify(game.tv(k.state, k.ctx))),
    phone: (id) => JSON.parse(JSON.stringify(game.phone(k.state, id, k.ctx))),
  };
  k.state = game.start(k.ctx, last, how);
  return k;
}
/** The same "random" numbers every time. */
export const seeded = (n) => () => { n = (n * 1103515245 + 12345) % 2147483648; return n / 2147483648; };
