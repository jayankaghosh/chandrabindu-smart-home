import {createSseParser, openEvents} from '../src/api/sse';

const collect = () => {
  const calls: [string, string][] = [];
  return {calls, parser: createSseParser((e, d) => calls.push([e, d]))};
};
const SNAP = 'event: snapshot\ndata: {"devices":[]}\n\n';

describe('createSseParser', () => {
  test('one push, one event', () => {
    const {calls, parser} = collect();
    parser.push(SNAP);
    expect(calls).toEqual([['snapshot', '{"devices":[]}']]);
  });

  test('pieces split inside the name, the JSON and between the newlines', () => {
    const {calls, parser} = collect();
    parser.push('eve');
    parser.push('nt: snapshot\ndata: {"devi');
    parser.push('ces":[]}\n');
    expect(calls).toEqual([]);
    parser.push('\n');
    expect(calls).toEqual([['snapshot', '{"devices":[]}']]);
  });

  test('CRLF, comments, several events and multi-line data', () => {
    const a = collect();
    a.parser.push(SNAP.replace(/\n/g, '\r\n'));
    expect(a.calls).toEqual([['snapshot', '{"devices":[]}']]);
    const b = collect();
    b.parser.push(': ping\n\n');
    expect(b.calls).toEqual([]);
    b.parser.push('event: a\ndata: 1\n\nevent: b\ndata: 2\n\n');
    b.parser.push('data: a\ndata: b\n\n');
    expect(b.calls).toEqual([['a', '1'], ['b', '2'], ['message', 'a\nb']]);
  });
});

describe('openEvents', () => {
  class FakeXhr {
    static all: FakeXhr[] = [];
    readyState = 0;
    status = 0;
    responseText = '';
    headers: Record<string, string> = {};
    aborted = false;
    onreadystatechange: any;
    onprogress: any;
    onerror: any;
    onabort: any;
    ontimeout: any;
    url = '';
    constructor() {
      FakeXhr.all.push(this);
    }
    open(_m: string, url: string) {
      this.url = url;
    }
    setRequestHeader(k: string, v: string) {
      this.headers[k] = v;
    }
    send() {}
    abort() {
      this.aborted = true;
    }
    head(status: number) {
      this.status = status;
      this.readyState = 2;
      this.onreadystatechange?.();
    }
    text(more: string) {
      this.responseText += more;
      this.readyState = 3;
      this.onprogress?.();
    }
  }
  const handlers = () => ({onEvent: jest.fn(), onNoStream: jest.fn(), onUnauthorized: jest.fn(), onClosed: jest.fn()});
  beforeEach(() => {
    FakeXhr.all = [];
    (globalThis as any).XMLHttpRequest = FakeXhr;
  });

  test('asks for the stream with the bearer token', () => {
    openEvents('http://h', 'tok', handlers());
    expect(FakeXhr.all[0].url).toBe('http://h/api/events');
    expect(FakeXhr.all[0].headers).toMatchObject({Accept: 'text/event-stream', Authorization: 'Bearer tok'});
  });

  test('204 is no stream, 401 is unauthorized, neither is a close', () => {
    const a = handlers();
    openEvents('http://h', 't', a);
    FakeXhr.all[0].head(204);
    FakeXhr.all[0].readyState = 4;
    FakeXhr.all[0].onreadystatechange?.();
    expect(a.onNoStream).toHaveBeenCalledTimes(1);
    expect(a.onClosed).not.toHaveBeenCalled();
    const b = handlers();
    openEvents('http://h', 't', b);
    FakeXhr.all[1].head(401);
    expect(b.onUnauthorized).toHaveBeenCalledTimes(1);
    expect(b.onClosed).not.toHaveBeenCalled();
  });

  test('delivers events as they arrive, and an end is a close', () => {
    const h = handlers();
    openEvents('http://h', 't', h);
    const x = FakeXhr.all[0];
    x.head(200);
    x.text('event: snapshot\ndata: {}\n\nevent: cha');
    expect(h.onEvent.mock.calls).toEqual([['snapshot', '{}']]);
    x.text('nge\ndata: {"a":1}\n\n');
    expect(h.onEvent.mock.calls).toEqual([['snapshot', '{}'], ['change', '{"a":1}']]);
    x.readyState = 4;
    x.onreadystatechange();
    expect(h.onClosed).toHaveBeenCalledTimes(1);
  });

  test('an error is a close; closing stops everything', () => {
    const h = handlers();
    const close = openEvents('http://h', 't', h);
    FakeXhr.all[0].head(200);
    FakeXhr.all[0].onerror();
    expect(h.onClosed).toHaveBeenCalledTimes(1);
    const h2 = handlers();
    const close2 = openEvents('http://h', 't', h2);
    const x = FakeXhr.all[1];
    x.head(200);
    close2();
    expect(x.aborted).toBe(true);
    expect(x.onerror).toBeNull();
    expect(h2.onClosed).not.toHaveBeenCalled();
    close();
  });

  test('a long stream is replaced by a new one without a close', () => {
    const h = handlers();
    const close = openEvents('http://h', 't', h, 100);
    const x = FakeXhr.all[0];
    x.head(200);
    x.text(`data: ${'x'.repeat(120)}\n\n`);
    expect(h.onEvent).toHaveBeenCalledTimes(1);
    expect(x.aborted).toBe(true);
    expect(FakeXhr.all).toHaveLength(2);
    expect(h.onClosed).not.toHaveBeenCalled();
    FakeXhr.all[1].head(200);
    FakeXhr.all[1].text('data: y\n\n');
    expect(h.onEvent).toHaveBeenCalledTimes(2);
    close();
    expect(FakeXhr.all[1].aborted).toBe(true);
  });

  describe('idle watchdog', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    test('60 s with no bytes closes the stream once', () => {
      const h = handlers();
      openEvents('http://h', 't', h);
      FakeXhr.all[0].head(200);
      jest.advanceTimersByTime(59_999);
      expect(h.onClosed).not.toHaveBeenCalled();
      jest.advanceTimersByTime(1);
      expect(h.onClosed).toHaveBeenCalledTimes(1);
      expect(FakeXhr.all[0].aborted).toBe(true);
      jest.advanceTimersByTime(120_000);
      expect(h.onClosed).toHaveBeenCalledTimes(1);
    });

    test('a keepalive at 50 s pushes the deadline back', () => {
      const h = handlers();
      openEvents('http://h', 't', h);
      const x = FakeXhr.all[0];
      x.head(200);
      jest.advanceTimersByTime(50_000);
      x.text(': keepalive\n\n');
      jest.advanceTimersByTime(59_999);
      expect(h.onClosed).not.toHaveBeenCalled();
      jest.advanceTimersByTime(1);
      expect(h.onClosed).toHaveBeenCalledTimes(1);
    });

    test('close() means the timer never fires', () => {
      const h = handlers();
      const close = openEvents('http://h', 't', h);
      FakeXhr.all[0].head(200);
      close();
      jest.advanceTimersByTime(600_000);
      expect(h.onClosed).not.toHaveBeenCalled();
    });

    test('a replaced long stream does not leave the old timer running', () => {
      const h = handlers();
      openEvents('http://h', 't', h, 100);
      FakeXhr.all[0].head(200);
      FakeXhr.all[0].text(`data: ${'x'.repeat(120)}\n\n`);
      FakeXhr.all[1].head(200);
      FakeXhr.all[1].text(': ka\n');
      jest.advanceTimersByTime(59_999);
      expect(h.onClosed).not.toHaveBeenCalled();
    });
  });
});
