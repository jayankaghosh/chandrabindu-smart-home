// Server-sent events for the hub's /api/events. fetch buffers a stream on Vega, so this reads an XMLHttpRequest as it progresses.

/** Feeds text in as it arrives; calls `onEvent` once per complete event (a blank line ends it). */
export function createSseParser(onEvent: (event: string, data: string) => void) {
  let rest = '';
  let name = '';
  let data: string[] = [];
  return {
    push(chunk: string) {
      rest += chunk;
      const lines = rest.split('\n');
      rest = lines.pop() ?? '';
      for (let line of lines) {
        if (line.endsWith('\r')) line = line.slice(0, -1);
        if (line === '') {
          if (data.length) onEvent(name || 'message', data.join('\n'));
          name = '';
          data = [];
        } else if (line[0] === ':') {
          continue;
        } else {
          const i = line.indexOf(':');
          const field = i < 0 ? line : line.slice(0, i);
          let value = i < 0 ? '' : line.slice(i + 1);
          if (value[0] === ' ') value = value.slice(1);
          if (field === 'event') name = value;
          else if (field === 'data') data.push(value);
        }
      }
    },
  };
}

export type EventsHandlers = {
  onEvent: (event: string, data: string) => void;
  /** The hub has no gateway to stream from (204). */
  onNoStream(): void;
  onUnauthorized(): void;
  /** The stream broke, or the server ended or refused it: then `status` says how. */
  onClosed(status?: number): void;
};

export const IDLE_MS = 60_000;

/** Opens the stream; returns a function that closes it. A stream past `maxText` characters is replaced by a fresh one, silently. */
export function openEvents(base: string, token: string, h: EventsHandlers, maxText = 1_000_000, path = '/api/events', idleMs = IDLE_MS): () => void {
  let stopped = false;
  let current: XMLHttpRequest | null = null;
  let idle: ReturnType<typeof setTimeout> | null = null;

  const open = () => {
    const x = new XMLHttpRequest();
    current = x;
    let seen = 0;
    let checked = false;
    let ended = false;
    const parser = createSseParser(h.onEvent);
    // The hub sends a keepalive every 20 s; silence for `idleMs` means a dead link that raised no error.
    const arm = () => {
      if (idle) clearTimeout(idle);
      idle = setTimeout(() => end(h.onClosed), idleMs);
    };
    const detach = () => {
      if (idle) clearTimeout(idle);
      idle = null;
      x.onreadystatechange = x.onprogress = x.onerror = x.onabort = x.ontimeout = null;
    };
    const end = (f: () => void) => {
      if (ended || stopped) return;
      ended = true;
      detach();
      x.abort();
      f();
    };
    const flush = () => {
      const text = x.responseText ?? '';
      if (text.length > seen) {
        const chunk = text.slice(seen);
        seen = text.length;
        parser.push(chunk);
      }
    };
    const progress = () => {
      if (ended || stopped) return;
      arm();
      if (!checked) return;
      flush();
      if (ended || stopped) return;
      if (seen > maxText) {
        ended = true;
        detach();
        x.abort();
        open();
      }
    };
    x.open('GET', `${base}${path}`);
    x.setRequestHeader('Accept', 'text/event-stream');
    x.setRequestHeader('Cache-Control', 'no-cache');
    x.setRequestHeader('Authorization', `Bearer ${token}`);
    x.onreadystatechange = () => {
      if (x.readyState >= 2 && !checked) {
        if (x.status === 204) return end(h.onNoStream);
        if (x.status === 401) return end(h.onUnauthorized);
        if (x.status !== 200) return end(() => h.onClosed(x.status));
        checked = true;
      }
      if (x.readyState === 4) {
        progress();
        end(h.onClosed);
      }
    };
    x.onprogress = progress;
    x.onerror = x.onabort = x.ontimeout = () => end(h.onClosed);
    arm();
    x.send();
  };

  open();
  return () => {
    stopped = true;
    const x = current;
    if (x) {
      if (idle) clearTimeout(idle);
      x.onreadystatechange = x.onprogress = x.onerror = x.onabort = x.ontimeout = null;
      x.abort();
    }
  };
}
