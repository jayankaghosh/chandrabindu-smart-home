// About, in the player: who made a film or episode, who is in it, its story and some trivia. The hub puts it together
// (lib/driveAbout.ts), so the web and every app show the same. The web's Theatre uses this too.
export type Person = {name: string; character?: string; photo?: string};
export type About = {title: string; year: number | null; directors: string[]; description: string; cast: Person[]; trivia: string[]};

export const aboutUrl = (path: string) => `/api/drive/about?path=${encodeURIComponent(path)}`;
/** "1999  ·  Directed by Ann Lee, Bo Chen". */
export const madeLine = (a: About) => [a.year, a.directors.length > 0 && `Directed by ${a.directors.join(', ')}`].filter(Boolean).join('  ·  ');
export type AboutPart = 'Story' | 'Cast' | 'Trivia';
/** What there is to open, in order. The panel starts with the first one open. */
export const aboutParts = (a: About): AboutPart[] =>
  (['Story', 'Cast', 'Trivia'] as const).filter(p => (p === 'Story' ? madeLine(a) || a.description : p === 'Cast' ? a.cast.length : a.trivia.length));
export const ABOUT_NONE = 'Nothing more is known about this one yet.';
export const ABOUT_LOST = "The hub didn't answer. Open About again to try once more.";
export const isBare = (a: About | null) => !a || (!madeLine(a) && !a.description && !a.cast.length && !a.trivia.length);
