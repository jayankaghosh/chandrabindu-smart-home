import {cardId, describe as say, DriveCard, findCards, genreRows, homeRows, isPersonal, pageRows, parseLibrary, withFound} from '../src/drive/library';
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
      {season: 1, episodes: [{episode: 2, file: 'Lost/S1/2.mkv', title: 'Walkabout', description: 'Locke hunts.'}, {episode: 1, file: 'Lost/S1/1.mkv', title: 'Pilot'}, {episode: 3, file: 'Lost/S1/3.mkv'}]}]},
    {folder: 'Empty', title: 'Empty', seasons: []},
  ],
};
const read = (o: unknown = LIB) => parseLibrary(typeof o === 'string' ? o : JSON.stringify(o), FILES);
const lib = read();
const ids = (cards: DriveCard[]) => cards.map(cardId);

test('films get their details by path; what has none keeps its cleaned name', () => {
  const swan = lib.videos[0];
  expect(swan).toMatchObject({title: 'Black Swan', year: 2010, description: 'A dancer.', genres: ['Thriller', 'Horror'], poster: 'Library/pictures/swan.jpg'});
  expect(titleOf(swan)).toBe('Black Swan');
  expect(titleOf(parseLibrary(null, [e('Loose.2001.mkv')]).plain[0])).toBe('Loose (2001)');
  expect(lib.plain.map(x => x.path)).toEqual(['Swan (2010)/s.mp4', 'Menu/m.mkv', 'Loose.2001.mkv']);
});

test('a video that is no listed film or episode is kept apart, and never on Home', () => {
  expect(lib.others.map(x => x.path)).toEqual(['Home/VID_1.mp4']);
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
    expect(r.others).toEqual([]);
    expect(r.series.map(s => s.title)).toEqual(['Show']);
  }
  expect(parseLibrary('\uFEFF' + JSON.stringify(LIB), FILES).series).toHaveLength(1);
});

test('one row per genre, the fullest first, films without one at the end, never a folder name', () => {
  const rows = genreRows(lib.plain, lib.series);
  expect(rows.map(r => [r.label, ids(r.cards)])).toEqual([
    ['Thriller', ['Swan (2010)/s.mp4', 'Menu/m.mkv', 'Lost']],
    ['Horror', ['Swan (2010)/s.mp4']],
    ['Mystery', ['Lost']],
    ['More films', ['Loose.2001.mkv']],
  ]);
});

test('home: continue watching, recently added, suggestions, series, then genres', () => {
  const places = {'Menu/m.mkv': '60000:100000:5', 'Lost/S1/1.mkv': '400:1000:9'};
  const started = {Lost: '400:1000:9:Lost/S1/1.mkv'};
  const taste = {ratings: {}, suggested: ['Lost', 'gone.mkv'], wanted: [{title: 'Heat', year: 1995, kind: 'film' as const, why: 'Tense.'}]};
  const rows = homeRows(lib, {films: places, series: started}, taste);
  expect(rows.map(r => r.label)).toEqual(['Continue watching', 'Recently added', 'You might like', 'Worth adding to the drive', 'Series', 'Thriller', 'Horror', 'Mystery', 'More films']);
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
    ['Thriller', ['Swan (2010)/s.mp4', 'Menu/m.mkv']],
    ['Horror', ['Swan (2010)/s.mp4']],
  ]);
  // One series is not listed again under each of its genres.
  expect(pageRows('series', lib, places, taste).map(r => [r.label, ids(r.cards)])).toEqual([['Continue watching', ['Lost/S1/1.mkv']], ['All series', ['Lost']]]);
  expect(pageRows('home', lib, places, taste)).toEqual(homeRows(lib, places, taste));
});

describe('search', () => {
  const other = {audio: [e('Songs/Blue Swan.mp3', 'audio')], image: [], text: []};
  const find = (q: string) => ids(findCards(q, lib, other));
  test('by title, the start of the title first', () => {
    expect(find('sw')).toEqual(['Swan (2010)/s.mp4', 'Songs/Blue Swan.mp3']);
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
  test('other videos by their name', () => expect(find('vid')).toEqual(['Home/VID_1.mp4']));
  test('nothing for no match; without a query the films and series', () => {
    expect(find('zzz')).toEqual([]);
    expect(find(' ')).toEqual(['Swan (2010)/s.mp4', 'Menu/m.mkv', 'Loose.2001.mkv', 'Lost']);
  });
});

test('the library\'s own files, artwork and info files are nobody\'s photos or documents', () => {
  for (const p of ['Library/pictures/swan.jpg', 'Library/library.json', 'Films/poster.jpg', 'Films/film.json', 'Lost/series.json']) expect(isPersonal(e(p, 'image'))).toBe(false);
  for (const p of ['Gallery/beach.jpg', 'notes.txt', 'Library of us/a.jpg']) expect(isPersonal(e(p, 'image'))).toBe(true);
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
  const find = (l: typeof lib, q: string) => ids(findCards(q, l, {audio: [], image: [], text: []}));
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
  expect(JSON.stringify(say(findCards('aronofski', read, {audio: [], image: [], text: []})[0], {films: {}, series: {}}))).not.toContain('aronofski');
});
