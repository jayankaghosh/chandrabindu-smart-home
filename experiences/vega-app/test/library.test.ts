import {cardId, describe as say, DriveCard, findCards, forget, genreRows, homeRows, isContinuing, pageRows, parseLibrary, withFound} from '../src/drive/library';
import {DriveEntry, DriveKind, titleOf} from '../src/drive/titles';

const e = (path: string, kind: DriveKind = 'video', extra: object = {}): DriveEntry => ({
  path, name: path.slice(path.lastIndexOf('/') + 1), parent: path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '', kind, size: 1, mtime: 0, ...extra,
});
const FILES = ['Swan (2010)/s.mp4', 'Menu/m.mkv', 'Loose.2001.mkv', 'Lost/S1/1.mkv', 'Lost/S1/2.mkv', 'Lost/S0/1.mkv', 'Home/VID_1.mp4'].map(p => e(p));
const LIB = {
  films: [
    {file: 'Swan (2010)/s.mp4', title: 'Black Swan', year: 2010, description: ' A dancer. ', genres: ['Thriller', 'Horror'], keywords: ['ballet'], poster: 'Library/pictures/swan.jpg', backdrop: 'Library/pictures/swan-wide.jpg'},
    {file: 'Menu/m.mkv', title: 'The Menu', year: 2022, genres: ['Thriller'], keywords: ['chef', 'island']},
    {file: 'gone.mkv', title: 'Gone', genres: ['Drama']},
    {file: 'Loose.2001.mkv', title: 'Loose'},
    {file: 'Home/VID_1.mp4'},
    null,
  ],
  series: [
    {folder: 'Lost', title: 'Lost', year: 2004, description: 'On an island.', genres: ['Mystery', 'Thriller'], keywords: ['plane crash'], poster: 'Library/pictures/lost.jpg', seasons: [
      {season: 0, episodes: [{episode: 1, file: 'Lost/S0/1.mkv', title: 'Recap'}]},
      {season: 1, episodes: [{episode: 2, file: 'Lost/S1/2.mkv', title: 'Walkabout', description: 'Locke hunts.', nextAt: 2465}, {episode: 1, file: 'Lost/S1/1.mkv', title: 'Pilot'}, {episode: 3, file: 'Lost/S1/3.mkv'}]}]},
    {folder: 'Empty', title: 'Empty', seasons: []},
  ],
};
const read = (o: unknown = LIB) => parseLibrary(typeof o === 'string' ? o : JSON.stringify(o), FILES);
const lib = read();
const ids = (cards: DriveCard[]) => cards.map(cardId);

test('an episode says when the next one is offered', () => {
  expect(lib.series[0].episodes.map(e => e.nextAt)).toEqual([undefined, 2465, undefined, undefined]);
});

test('films get their details by path; what has none keeps its cleaned name', () => {
  const swan = lib.videos[0];
  expect(swan).toMatchObject({title: 'Black Swan', year: 2010, description: 'A dancer.', genres: ['Thriller', 'Horror'], poster: 'Library/pictures/swan.jpg'});
  expect(titleOf(swan)).toBe('Black Swan');
  expect(titleOf(parseLibrary(null, [e('Loose.2001.mkv')]).plain[0])).toBe('Loose (2001)');
  expect(lib.plain.map(x => x.path)).toEqual(['Swan (2010)/s.mp4', 'Menu/m.mkv', 'Loose.2001.mkv']);
});

test('a video that is no listed film or episode is left out', () => {
  for (const l of [lib.videos, lib.plain]) expect(l.map(x => x.path)).not.toContain('Home/VID_1.mp4');
  expect(lib.videos).toHaveLength(FILES.length - 1);
  const places = {films: {'Home/VID_1.mp4': '60000:100000:5'}, series: {}};
  expect(homeRows(lib, places, {ratings: {}, suggested: ['Home/VID_1.mp4'], wanted: []}).flatMap(r => ids(r.cards))).not.toContain('Home/VID_1.mp4');
});

test('a series lists the episodes that exist, in order, specials last, under its folder as the id', () => {
  expect(lib.series).toHaveLength(1);
  const [lost] = lib.series;
  expect(lost).toMatchObject({id: 'Lost', title: 'Lost', year: 2004, description: 'On an island.', poster: 'Library/pictures/lost.jpg'});
  expect(lost.episodes.map(x => [x.season, x.number, x.title, x.description])).toEqual([[1, 1, 'Pilot', null], [1, 2, 'Walkabout', 'Locke hunts.'], [0, 1, 'Recap', null]]);
});

test('without a readable library everything is still there, series found by their file names', () => {
  const files = ['A.mkv', 'Show/Show.S01E01.mkv', 'Show/Show.S01E02.mkv'].map(p => e(p));
  for (const bad of [null, '', '{oops', 'null', '[]', '{"films":3,"series":{}}']) {
    const r = parseLibrary(bad, files);
    expect(r.plain.map(x => x.path)).toEqual(['A.mkv']);
    expect(r.series.map(s => s.title)).toEqual(['Show']);
  }
  expect(parseLibrary('\uFEFF' + JSON.stringify(LIB), FILES).series).toHaveLength(1);
});

test('one row per genre, the widest last, films without one at the end, never a folder name', () => {
  const rows = genreRows(lib.plain, lib.series);
  expect(rows.map(r => [r.label, ids(r.cards)])).toEqual([
    ['Horror', ['Swan (2010)/s.mp4']],
    ['Mystery', ['Lost']],
    ['Thriller', ['Swan (2010)/s.mp4', 'Menu/m.mkv', 'Lost']],
    ['More films', ['Loose.2001.mkv']],
  ]);
  // The narrow groups come first, in the library's order; a name nothing has is no row.
  const none = {films: {}, series: {}}, taste = {ratings: {}, suggested: [], wanted: []};
  const first = read({...LIB, rows: ['mystery', 'Eerie', 'Thriller']});
  expect(homeRows(first, none, taste).map(r => r.label).slice(-4)).toEqual(['Mystery', 'Thriller', 'Horror', 'More films']);
  expect(pageRows('films', first, none, taste).map(r => r.label).slice(-2)).toEqual(['Thriller', 'Horror']);
  // This person's own choice and order of them; the ones that don't suit them are gone, the rest stay.
  const own = (rows: string[]) => homeRows(first, none, {...taste, rows}).map(r => r.label).slice(2);
  expect(own(['Thriller', 'Mystery'])).toEqual(['Thriller', 'Mystery', 'Horror', 'More films']);
  expect(own(['thriller'])).toEqual(['Thriller', 'Horror', 'More films']);
  expect(own([])).toEqual(['Horror', 'More films']);
  // The best matches start each row; the others keep the library's order.
  const thrillers = homeRows(lib, none, {...taste, best: ['Lost', 'gone.mkv', 'Menu/m.mkv']}).find(r => r.label === 'Thriller')!;
  expect(ids(thrillers.cards)).toEqual(['Lost', 'Menu/m.mkv', 'Swan (2010)/s.mp4']);
});

test('home: continue watching, recently added, suggestions, series, then genres', () => {
  const places = {'Menu/m.mkv': '60000:100000:5', 'Lost/S1/1.mkv': '400:1000:9'};
  const started = {Lost: '400:1000:9:Lost/S1/1.mkv'};
  const taste = {ratings: {}, suggested: ['Lost', 'gone.mkv'], wanted: [{title: 'Heat', year: 1995, kind: 'film' as const, why: 'Tense.'}]};
  const rows = homeRows(lib, {films: places, series: started}, taste);
  expect(rows.map(r => r.label)).toEqual(['Continue watching', 'Recently added', 'You might like', 'Worth adding to the drive', 'Series', 'Horror', 'Mystery', 'Thriller', 'More films']);
  // Carries on with the episode itself.
  expect(ids(rows[0].cards)).toEqual(['Lost/S1/1.mkv', 'Menu/m.mkv']);
  expect(rows[0].cards[0]).toMatchObject({series: {id: 'Lost'}, episode: {number: 1}});
  expect(ids(rows[2].cards)).toEqual(['Lost']);
  expect(rows[3].cards[0]).toMatchObject({wanted: true, entry: {path: 'wanted:Heat (1995)', title: 'Heat', description: 'Tense.'}});
  expect(new Set(rows.map(r => r.key)).size).toBe(rows.length);
});

test('Films and Series have rows like Home, of their own kind alone', () => {
  const taste = {ratings: {}, suggested: ['Lost', 'Menu/m.mkv'], wanted: [{title: 'Heat', year: 1995, kind: 'film' as const, why: 'Tense.'}]};
  const places = {films: {'Menu/m.mkv': '60000:100000:5'}, series: {Lost: '400:1000:9:Lost/S1/1.mkv'}};
  const films = pageRows('films', lib, places, taste);
  expect(films.map(r => [r.label, ids(r.cards)])).toEqual([
    ['Continue watching', ['Menu/m.mkv']],
    ['Recently added', ['Swan (2010)/s.mp4', 'Menu/m.mkv', 'Loose.2001.mkv']],
    ['You might like', ['Menu/m.mkv']],
    ['All films', ['Swan (2010)/s.mp4', 'Loose.2001.mkv', 'Menu/m.mkv']],
    ['Horror', ['Swan (2010)/s.mp4']],
    ['Thriller', ['Swan (2010)/s.mp4', 'Menu/m.mkv']],
  ]);
  // One series is not listed again under each of its genres.
  expect(pageRows('series', lib, places, taste).map(r => [r.label, ids(r.cards)])).toEqual([['Continue watching', ['Lost/S1/1.mkv']], ['All series', ['Lost']]]);
  expect(pageRows('home', lib, places, taste)).toEqual(homeRows(lib, places, taste));
});

describe('watched', () => {
  const taste = {ratings: {}, suggested: ['Swan (2010)/s.mp4', 'Lost'], wanted: []};
  const shown = (page: 'home' | 'films' | 'series', films: Record<string, string>, series: Record<string, string> = {}) =>
    pageRows(page, lib, {films, series}, taste).map(r => [r.label, ids(r.cards)]);
  // Swan was seen, Loose was seen and barely started again, and The Menu is being watched a second time.
  const films = {
    'Swan (2010)/s.mp4': '99000:100000:5', 'Loose.2001.mkv': '0:100000:8', 'seen:Loose.2001.mkv': '99000:100000:7',
    'Menu/m.mkv': '60000:100000:9', 'seen:Menu/m.mkv': '99000:100000:3',
  };

  test('what was seen is only in Watch it again, in the middle, the last one first', () => {
    expect(shown('home', films)).toEqual([
      ['Continue watching', ['Menu/m.mkv']], ['Recently added', ['Lost']], ['You might like', ['Lost']],
      ['Watch it again', ['Loose.2001.mkv', 'Swan (2010)/s.mp4']],
      ['Series', ['Lost']], ['Mystery', ['Lost']], ['Thriller', ['Lost']],
    ]);
    expect(shown('films', films)).toEqual([['Continue watching', ['Menu/m.mkv']], ['Watch it again', ['Loose.2001.mkv', 'Swan (2010)/s.mp4']]]);
    expect(ids(findCards('swan', lib))).toEqual(['Swan (2010)/s.mp4']);
  });

  test('a series is seen after its last episode, or once every episode was', () => {
    expect(shown('series', {}, {Lost: '990:1000:5:Lost/S0/1.mkv'})).toEqual([['Watch it again', ['Lost']]]);
    expect(shown('series', {}, {Lost: '990:1000:5:Lost/S1/2.mkv'})).toEqual([['Continue watching', ['Lost/S0/1.mkv']], ['All series', ['Lost']]]);
    const every = {'Lost/S1/1.mkv': '400:1000:9', 'seen:Lost/S1/1.mkv': '990:1000:1', 'seen:Lost/S1/2.mkv': '990:1000:2', 'Lost/S0/1.mkv': '990:1000:3'};
    expect(shown('series', every, {Lost: '400:1000:9:Lost/S1/1.mkv'})).toEqual([['Continue watching', ['Lost/S1/1.mkv']]]);
    expect(shown('series', every)).toEqual([['Watch it again', ['Lost']]]);
  });
});

describe('search', () => {
  const find = (q: string) => ids(findCards(q, lib));
  test('by title, the start of the title first', () => {
    expect(find('sw')).toEqual(['Swan (2010)/s.mp4']);
    expect(find('menu')).toEqual(['Menu/m.mkv']);
    expect(find('the m')).toEqual(['Menu/m.mkv']);
  });
  test('by genre, keyword and year, titles before those', () => {
    expect(find('thriller')).toEqual(['Swan (2010)/s.mp4', 'Menu/m.mkv', 'Lost']);
    expect(find('ballet')).toEqual(['Swan (2010)/s.mp4']);
    expect(find('island')).toEqual(['Menu/m.mkv']);
    expect(find('2022')).toEqual(['Menu/m.mkv']);
    expect(find('horror 2010')).toEqual(['Swan (2010)/s.mp4']);
  });
  test('a series once by its name, an episode by its own', () => {
    expect(find('lost')).toEqual(['Lost']);
    expect(find('walk')).toEqual(['Lost/S1/2.mkv']);
    expect(find('lost pilot')).toEqual(['Lost/S1/1.mkv']);
  });
  test('never someone\'s own video', () => expect(find('vid')).toEqual([]));
  test('nothing for no match; without a query the films and series', () => {
    expect(find('zzz')).toEqual([]);
    expect(find(' ')).toEqual(['Swan (2010)/s.mp4', 'Menu/m.mkv', 'Loose.2001.mkv', 'Lost']);
  });
});

test('what a card says: year and genres, the time left, or the episode to carry on with', () => {
  const [lost] = lib.series;
  const places = {films: {'Menu/m.mkv': '1200000:7800000:5', 'Lost/S1/2.mkv': '600000:2280000:9'}, series: {}};
  expect(say({entry: lib.plain[0]}, places)).toEqual({title: 'Black Swan', info: '2010  ·  Thriller, Horror', under: '2010', about: 'A dancer.', progress: null});
  expect(say({entry: lib.plain[1]}, places)).toMatchObject({info: '2022  ·  Thriller  ·  1 h 50 min left', under: '1 h 50 min left', progress: 1200000 / 7800000});
  expect(say({entry: lost.episodes[1].entry, series: lost}, places)).toMatchObject({title: 'Lost', info: '2004  ·  2 seasons, 3 episodes  ·  Mystery, Thriller', about: 'On an island.', progress: null});
  expect(say({entry: lost.episodes[1].entry, series: lost, episode: lost.episodes[1]}, places)).toMatchObject({title: 'Lost', info: 'S1 E2, Walkabout  ·  28 min left', under: 'S1 E2, Walkabout', about: 'Locke hunts.'});
});

test('what the AI search found is found by itself afterwards, and never shown', () => {
  const find = (l: typeof lib, q: string) => ids(findCards(q, l));
  expect(find(lib, 'aronofsky')).toEqual([]);
  const once = withFound(lib, {ids: ['Swan (2010)/s.mp4', 'Lost'], words: ['aronofski', 'darren aronofsky']});
  for (const q of ['aronofski', 'darren aronofsky']) expect(find(once, q)).toEqual(['Swan (2010)/s.mp4', 'Lost']);
  // The next answer to the same words takes the wrong one back; the untouched films keep their objects.
  const again = withFound(once, {ids: ['Swan (2010)/s.mp4'], words: ['aronofski', 'darren aronofsky']});
  expect(find(again, 'aronofski')).toEqual(['Swan (2010)/s.mp4']);
  expect(again.plain[1]).toBe(lib.plain[1]);
  expect(withFound(again, {ids: [], words: ['aronofski']})).toBe(again);
  // The same from the file.
  const read = parseLibrary(JSON.stringify({...LIB, films: [{...LIB.films[0], found: ['aronofski']}]}), FILES);
  expect(find(read, 'aronofski')).toEqual(['Swan (2010)/s.mp4']);
  expect(JSON.stringify(say(findCards('aronofski', read)[0], {films: {}, series: {}}))).not.toContain('aronofski');
});

describe('taken out of Continue watching', () => {
  const lost = lib.series[0];
  const [film, show, ep]: DriveCard[] = [{entry: lib.plain[0]}, {entry: lost.episodes[0].entry, series: lost}, {entry: lost.episodes[1].entry, series: lost, episode: lost.episodes[1]}];
  const [a, b] = lost.episodes.map(x => x.entry.path);
  const places = {films: {[film.entry.path]: '60000:900000:5', [a]: '890000:900000:6', 'Menu/m.mkv': '60000:900000:4'}, series: {[lost.id]: `60000:900000:7:${b}`}};
  const merged = (p: typeof places) => ({films: {...places.films, ...p.films}, series: {...places.series, ...p.series}});
  const row = (p: typeof places) => homeRows(lib, p, {ratings: {}, suggested: [], wanted: []}).find(r => r.key === 'continue')?.cards.map(cardId);

  test('it is offered only for what is in there', () => {
    expect([film, show, ep].map(c => isContinuing(c, places))).toEqual([true, true, true]);
    expect([film, show, ep].map(c => isContinuing(c, {films: {}, series: {}}))).toEqual([false, false, false]);
    expect(isContinuing({...film, wanted: true}, places)).toBe(false);
  });

  test('a film was never played, and nothing else changes', () => {
    const f = forget(film, places, 99);
    expect(f).toEqual({films: {[film.entry.path]: '0:0:99'}, series: {}});
    expect(row(merged(f as typeof places))).toEqual([b, 'Menu/m.mkv']);
    expect(isContinuing(film, merged(f as typeof places))).toBe(false);
  });

  test('a series goes with every episode played, from either of its cards, and starts at the beginning again', () => {
    for (const card of [show, ep]) {
      const f = forget(card, places, 99);
      expect(f).toEqual({films: {[a]: '0:0:99'}, series: {[lost.id]: `0:0:99:${b}`}});
      const now = merged(f as typeof places);
      expect(row(now)).toEqual([film.entry.path, 'Menu/m.mkv']);
      expect(isContinuing(card, now)).toBe(false);
      expect(say(card, now).progress).toBeNull();
    }
  });
});
