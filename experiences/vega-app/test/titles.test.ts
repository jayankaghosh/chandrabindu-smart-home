import {artwork, byTopFolder, cleanTitle, DriveEntry, DriveKind, fmtSize, isArtwork, isSubtitleFile, nextInRow, topFolder} from '../src/drive/titles';

const e = (path: string, kind: DriveKind = 'video'): DriveEntry => ({
  path, name: path.slice(path.lastIndexOf('/') + 1), parent: path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '', kind, size: 1, mtime: 0,
});
const pic = (p: string) => e(p, 'image');

test('cleanTitle', () => {
  expect(cleanTitle('The.Movie.2019.1080p.mkv')).toBe('The Movie (2019)');
  expect(cleanTitle('Some_Film_(2004)_[x264].mp4')).toBe('Some Film (2004)');
  expect(cleanTitle('Holiday.720p.WEBRip.mkv')).toBe('Holiday');
  expect(cleanTitle('Birthday party.mov')).toBe('Birthday party');
  expect(cleanTitle('Song - Artist.mp3')).toBe('Song - Artist');
  expect(cleanTitle('Mulholland.Drive.2001.Criterion.1080p.BluRay.x264-Console.mkv')).toBe('Mulholland Drive (2001)');
  expect(cleanTitle('Blade.Runner.2049.2017.2160p.mkv')).toBe('Blade Runner 2049 (2017)');
  expect(cleanTitle('Blade.Runner.2049.2017.mkv')).toBe('Blade Runner 2049 (2017)');
  expect(cleanTitle('2001.A.Space.Odyssey.1968.mkv')).toBe('2001 A Space Odyssey (1968)');
  expect(cleanTitle('[YTS] Black Swan (2010) [1080p].mp4')).toBe('Black Swan (2010)');
  expect(cleanTitle('Lost.S01E01.x265.mkv')).toBe('Lost S01E01');
  expect(cleanTitle('1080p.mkv')).toBe('1080p');
  expect(cleanTitle('2019.mp4')).toBe('2019');
  expect(cleanTitle('.hidden')).toBe('.hidden');
});

test('isArtwork and isSubtitleFile', () => {
  for (const n of ['poster.JPG', 'Movie-fanart.webp', 'cover.jpeg', 'Film-Poster.JPG']) expect(isArtwork(n)).toBe(true);
  for (const n of ['holiday.jpg', 'poster.mkv', 'Posters of 1999.jpg', 'David Lynch.png']) expect(isArtwork(n)).toBe(false);
  expect(isSubtitleFile('a.SRT')).toBe(true);
  expect(isSubtitleFile('a.ssa')).toBe(true);
  expect(isSubtitleFile('a.mkv')).toBe(false);
});

test('artwork', () => {
  const folder = [pic('poster.png'), pic('Movie-poster.jpg'), pic('fanart.jpg')];
  const a = artwork('Movie.mkv', folder);
  expect(a.poster?.path).toBe('Movie-poster.jpg');
  expect(a.backdrop?.path).toBe('fanart.jpg');
  const only = artwork('Movie.mkv', [pic('poster.png')]);
  expect(only.backdrop?.path).toBe('poster.png');
  const f2 = ['a.mkv', 'b.mkv', 'poster.png', 'b-poster.jpg', 'b-fanart.jpeg', 'background.png'].map(p => e(p, p.endsWith('mkv') ? 'video' : 'image'));
  expect(artwork('a.mkv', f2).poster?.path).toBe('poster.png');
  expect(artwork('a.mkv', f2).backdrop?.path).toBe('background.png');
  expect(artwork('b.mkv', f2).poster?.path).toBe('b-poster.jpg');
  expect(artwork('b.mkv', f2).backdrop?.path).toBe('b-fanart.jpeg');
  expect(artwork('a.mkv', [e('a.mkv'), pic('photo.jpg')]).poster).toBeUndefined();
});

test('rows', () => {
  expect(topFolder('joy/a.mkv')).toBe('joy');
  expect(topFolder('a.mkv')).toBeNull();
  const rows = byTopFolder([e('joy/a.mkv'), e('Movies/b.mkv'), e('loose.mkv'), e('joy/x/c.mkv')]);
  expect(rows.map(r => r[0])).toEqual(['joy', 'Movies']);
  expect(rows[0][1].map(x => x.path)).toEqual(['joy/a.mkv', 'joy/x/c.mkv']);
  const row = [e('a.mkv'), e('b.mp3', 'audio'), e('c.mkv')];
  expect(nextInRow(row, 'a.mkv')?.path).toBe('c.mkv');
  expect(nextInRow(row, 'c.mkv')).toBeNull();
  expect(nextInRow(row, 'gone.mkv')).toBeNull();
});

test('fmtSize', () => {
  expect(fmtSize(500)).toBe('500 B');
  expect(fmtSize(2048)).toBe('2 KB');
  expect(fmtSize(5 * 1024 * 1024)).toBe('5.0 MB');
  expect(fmtSize(3 * 1024 ** 3)).toBe('3.00 GB');
});
