// The QR on the sign-in screen: a phone approves it, and the hub then answers with an ordinary pairing code. TvLinkQr.kt is the same.
import React, {useEffect, useRef, useState} from 'react';
import {View} from 'react-native';
import {HubError, request} from '../api/hub';
import {tvModel} from './me';

const POLL_MS = 2500;
const RETRY_MS = 5000;

type Ask = {secret: string; qr: string[]};
type Answer = {state: 'waiting' | 'gone'} | {state: 'approved'; code: string};

/** The QR to show, a string of 0s and 1s per row, undefined until the hub has answered, or null while there is none. `onCode` signs in; a new QR follows if that fails. */
export function useLinkQr(address: string, onCode: (code: string) => Promise<unknown>): string[] | null | undefined {
  const [qr, setQr] = useState<string[] | null>();
  const signIn = useRef(onCode);
  signIn.current = onCode;
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const wait = (ms: number) => new Promise<void>(r => (timer = setTimeout(r, ms)));
    const post = <T,>(path: string, body: object) => request<T>(address, path, {method: 'POST', body, timeoutMs: 8000});
    (async () => {
      while (live) {
        try {
          const r = await post<Ask>('/api/pairing/request', {client: 'vega-tv', model: tvModel(), hub: address});
          if (!live) return;
          setQr(r.qr);
          let a: Answer = {state: 'waiting'};
          while (live && a.state === 'waiting') {
            await wait(POLL_MS);
            if (live) a = await post<Answer>('/api/pairing/request/poll', {secret: r.secret}).catch(() => ({state: 'waiting'}));
          }
          if (live && a.state === 'approved') await signIn.current(a.code);
        } catch (e) {
          if (!live) return;
          setQr(null);
          // A hub from before this has only codes to type.
          if (e instanceof HubError && e.status === 404) return;
          await wait(RETRY_MS);
        }
      }
    })();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [address]);
  return qr;
}

/** Where a row's dark squares are: [start, how many]. */
export function runs(row: string): [number, number][] {
  return [...row.matchAll(/1+/g)].map(m => [m.index!, m[0].length]);
}

export function Qr({rows, size}: {rows: string[]; size: number}) {
  // Whole points, so no hairlines show between rows. Four squares of white around it, as readers expect.
  const u = Math.floor(size / (rows.length + 8));
  return (
    <View role="img" aria-label="QR code to sign in with a phone" style={{backgroundColor: '#fff', borderRadius: 16, padding: u * 4}}>
      {rows.map((row, y) => (
        <View key={y} style={{width: u * rows.length, height: u}}>
          {runs(row).map(([x, n]) => (
            <View key={x} style={{position: 'absolute', left: x * u, width: n * u, height: u, backgroundColor: '#000'}} />
          ))}
        </View>
      ))}
    </View>
  );
}
