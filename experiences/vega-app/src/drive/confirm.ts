// What the hub wants agreed before a film or series starts (its data/confirmations.json). It arrives as blocks, never as
// HTML, so the web and both TVs show the same thing. The web's Theatre uses this too.
export type Run = {text: string; bold?: boolean; italic?: boolean; underline?: boolean; color?: string};
export type Block =
  | {type: 'text'; size: 'large' | 'normal' | 'small'; align: 'left' | 'center'; bullet?: string; runs: Run[]}
  | {type: 'image'; src: string; width: number; align: 'left' | 'center'; alt: string};
export type Confirmation = {id: string; title: string; blocks: Block[]; accept: string; deny: string};

export const CONFIRM = '/api/drive/confirm';
export const askUrl = (path: string) => `${CONFIRM}?path=${encodeURIComponent(path)}`;

/** What to ask before this video, first to last. A hub from before this (404) asks nothing; any other failure is thrown, so the film doesn't start unasked. */
export async function pending(get: () => Promise<{confirmations?: Confirmation[]}>): Promise<Confirmation[]> {
  try {
    return (await get()).confirmations ?? [];
  } catch (e) {
    if ((e as {status?: number})?.status === 404) return [];
    throw e;
  }
}
