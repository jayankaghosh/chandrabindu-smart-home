import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "drive-taste-"));
process.chdir(dir);
const { parseLibrary, readLibrary, checkLibrary } = await import(new URL("../lib/driveLibrary.ts", import.meta.url));
const t = await import(new URL("../lib/driveTaste.ts", import.meta.url));

const film = (title, genres, keywords = [], year = 2000) => ({ file: `${title}/${title}.mp4`, title, year, genres, keywords });
const LIB = {
  films: [
    film("Swan", ["Thriller", "Horror"], ["dance", "obsession"]),
    film("Menu", ["Thriller", "Horror", "Comedy"], ["chef"]),
    film("Drive", ["Thriller", "Mystery"], ["obsession"]),
    film("Bride", ["Animation", "Romance"]),
    film("Jury", ["Drama"]),
  ],
  series: [{ folder: "Lost", title: "Lost", year: 2004, genres: ["Mystery", "Drama"], keywords: ["island"], seasons: [{ season: 1, episodes: [{ episode: 1, file: "Lost/1.mkv" }, { episode: 2, file: "Lost/2.mkv" }] }] }],
};
const lib = parseLibrary(JSON.stringify(LIB));
const id = (s) => `${s}/${s}.mp4`;

test("the library lists films and series, and a broken one is empty", () => {
  assert.deepEqual(lib.map((x) => x.id), [id("Swan"), id("Menu"), id("Drive"), id("Bride"), id("Jury"), "Lost"]);
  assert.deepEqual(lib[5].episodes, ["Lost/1.mkv", "Lost/2.mkv"]);
  for (const bad of ["", "nope", "[]", '{"films":3}', '{"films":[null,{"title":"No file"},{"file":"x"}]}']) assert.deepEqual(parseLibrary(bad), []);
  assert.deepEqual(readLibrary(path.join(dir, "gone")), []);
});

test("suggests what shares genres and keywords with the liked, never something rated", () => {
  assert.deepEqual(t.suggest(lib, {}), []);
  const got = t.suggest(lib, { [id("Swan")]: 1 });
  assert.equal(got[0], id("Drive")); // the shared keyword tells more than a second shared genre
  assert.ok(got.includes(id("Menu")) && !got.includes(id("Swan")) && !got.includes(id("Bride")));
  assert.ok(!t.suggest(lib, { [id("Swan")]: 1, [id("Menu")]: -1 }).includes(id("Menu")));
  assert.deepEqual(t.suggest(lib, { [id("Swan")]: -1 }), []);
});

test("liked episodes speak for their series until the series itself is rated", () => {
  assert.ok(t.suggest(lib, { "Lost/1.mkv": 1 }).includes(id("Jury")));
  assert.ok(!t.suggest(lib, { "Lost/1.mkv": 1 }).includes("Lost"));
  assert.deepEqual(t.suggest(lib, { "Lost/1.mkv": 1, Lost: -1 }), []);
});

test("what is watched suggests too, and rare tags say more than common ones", () => {
  const now = 1e12, seen = { films: { [id("Swan")]: `500000:1000000:${now}` }, series: {} };
  const got = t.suggest(lib, {}, seen, now);
  assert.equal(got[0], id("Drive"));
  assert.ok(!got.includes(id("Swan"))); // already being watched
  // A dislike says more than having watched it.
  assert.deepEqual(t.suggest(lib, { [id("Swan")]: -1 }, seen, now), []);
  // One rare genre beats two that nearly everything has.
  const items = parseLibrary(JSON.stringify({ films: [
    film("Liked", ["Big", "Wide", "Rare"]), film("Common", ["Big", "Wide"]), film("Match", ["Rare"]), film("X", ["Big", "Wide"]), film("Y", ["Big", "Wide"]), film("Z", ["Other"]),
  ] }));
  assert.equal(t.suggest(items, { [id("Liked")]: 1 })[0], id("Match"));
  // Rows start with the matches; a title is no match for itself, and a disliked one is never put first.
  assert.equal(t.best(items, { [id("Liked")]: 1 })[0], id("Match"));
  assert.ok(!t.best(items, { [id("Liked")]: 1 }).includes(id("Liked")));
  assert.ok(!t.best(items, { [id("Liked")]: 1, [id("Match")]: -1 }).includes(id("Match")));
  assert.deepEqual(t.best(items, {}), []);
});

test("at most two of one film series are suggested, the best matches", () => {
  const items = parseLibrary(JSON.stringify({ films: [
    film("Liked", ["Funny"], ["burglar", "snow"]),
    film("Home Alone", ["Funny"], ["burglar", "snow"]), film("Home Alone 2: Lost in New York", ["Funny"], ["burglar"]),
    film("Home Alone 3", ["Funny"]), film("Kevin's Return", ["Funny"], ["Home Alone"]), film("Homeward", ["Funny"]),
    film("Other", ["Sad"]),
  ] }));
  assert.deepEqual(t.suggest(items, { [id("Liked")]: 1 }), [id("Home Alone"), id("Home Alone 2: Lost in New York"), id("Homeward")]);
});

test("the narrow groups weigh likes, dislikes and what is being watched", () => {
  const now = 1e12, day = 86_400_000, none = { films: {}, series: {} };
  const items = parseLibrary(JSON.stringify({
    films: [film("A", ["Eerie", "Drama"]), film("B", ["Eerie"]), film("C", ["Cosy"]), film("D", ["Cosy"]), film("E", ["Space"]), film("F", ["Heist"])],
    series: [{ ...LIB.series[0], genres: ["Island"] }],
  }));
  const names = ["Eerie", "Cosy", "Space", "Heist", "Island"];
  const got = (ratings, places = none, limit) => t.groupsFor(items, names, ratings, { ...none, ...places }, now, limit);
  // Nobody said anything yet: the library's own order.
  assert.deepEqual(got({}), names);
  assert.deepEqual(got({}, none, 2), ["Eerie", "Cosy"]);
  assert.equal(got({ [id("F")]: 1 })[0], "Heist");
  // Disliked groups go; one like against one dislike stays, but wins nothing.
  assert.deepEqual(got({ [id("C")]: -1 }), ["Eerie", "Space", "Heist", "Island"]);
  assert.ok(got({ [id("C")]: -1, [id("D")]: 1 }).includes("Cosy"));
  // Being watched counts, less than a like, less once it is old or over, and not at all when only looked at or taken out.
  const at = (pos, ago = 1) => `${pos}:1000000:${now - ago * day}`;
  assert.equal(got({}, { series: { Lost: `${at(5000)}:Lost/1.mkv` } })[0], "Island");
  assert.deepEqual(got({ [id("F")]: 1 }, { films: { [id("E")]: at(500000) } }).slice(0, 2), ["Heist", "Space"]);
  assert.deepEqual(got({}, { films: { [id("E")]: at(500000, 60), [id("F")]: at(500000) } }).slice(0, 2), ["Heist", "Space"]);
  assert.deepEqual(got({}, { films: { [id("E")]: at(990000), [id("F")]: at(500000) } }).slice(0, 2), ["Heist", "Space"]);
  assert.deepEqual(got({}, { films: { [id("E")]: at(1000), [id("F")]: `0:0:${now}` } }), names);
  // Seen to the end once still counts when it was barely started again.
  assert.equal(got({}, { films: { [id("F")]: at(1000), [`seen:${id("F")}`]: at(990000) } })[0], "Heist");
  // A dislike says more than having watched it.
  assert.ok(!got({ [id("E")]: -1 }, { films: { [id("E")]: at(500000) } }).includes("Space"));
});

test("ratings are kept per person, change and clear", () => {
  t.rate("Mia", "a", 1);
  t.rate("mia", "b", -1);
  assert.deepEqual(t.ratingsOf("mia"), { a: 1, b: -1 });
  t.rate("mia", "a", 0);
  assert.deepEqual(t.ratingsOf("mia"), { b: -1 });
  assert.deepEqual(t.ratingsOf("ravi"), {});
  t.rate("mia", "__proto__", 1);
  assert.equal(t.ratingsOf("mia").__proto__ === 1 || Object.keys(t.ratingsOf("mia")).includes("__proto__"), true);
});

test("the question is short: titles only, with what is already there", () => {
  const m = t.question(lib, { [id("Swan")]: 1, "Lost/1.mkv": 1, [id("Jury")]: -1, "wanted:Heat (1995)": -1 });
  const text = m.map((x) => x.content).join("\n");
  assert.match(text, /Liked: Swan \(2000\); Lost \(2004\)/);
  assert.match(text, /Disliked: Jury \(2000\); Heat \(1995\)/);
  assert.match(text, /Already have: .*Bride/);
  assert.ok(!text.includes(".mp4") && !text.includes(".mkv"));
  assert.ok(text.length < 1200, String(text.length));
});

test("the answer is checked: no repeats, nothing owned or turned down, nothing odd", () => {
  const pick = (title, extra = {}) => ({ title, year: 1999, kind: "film", why: "Tense.", ...extra });
  const got = t.parsePicks({ picks: [pick("Heat"), pick("heat"), pick("The Menu"), pick("Bride"), pick(""), pick("Dark", { kind: "series", year: "2017", why: 4 }), null] });
  assert.deepEqual(got.map((p) => [p.title, p.year, p.kind, p.why]), [["Heat", 1999, "film", "Tense."], ["The Menu", 1999, "film", "Tense."], ["Bride", 1999, "film", "Tense."], ["Dark", 2017, "series", ""]]);
  assert.deepEqual(t.fresh(got, lib, { "wanted:Heat (1999)": -1 }).map((p) => p.title), ["Dark"]);
  assert.deepEqual(t.parsePicks(null), []);
});

test("asks only after three ratings, once a day, and only when they changed", async () => {
  const day = 86_400_000;
  let asked = 0;
  const ask = async () => (asked++, JSON.stringify({ picks: [{ title: `Pick ${asked}`, year: 2001, kind: "film", why: "Close." }] }));
  const run = (now) => t.refresh("zoe", lib, ask, now);
  t.rate("zoe", id("Swan"), 1);
  t.rate("zoe", id("Jury"), -1);
  assert.equal(t.due("zoe", 0), false);
  t.rate("zoe", id("Drive"), 1);
  assert.equal(t.due("zoe", day), true);
  await Promise.all([run(day), run(day)]);
  assert.equal(asked, 1);
  assert.deepEqual(t.wanted("zoe", lib).map((p) => p.title), ["Pick 1"]);
  assert.equal(t.due("zoe", day * 5), false); // nothing changed
  t.rate("zoe", id("Bride"), 1);
  assert.equal(t.due("zoe", day + 1000), false); // too soon
  assert.equal(t.due("zoe", day * 2 + 1), true);
  await run(day * 2 + 1);
  assert.deepEqual(t.wanted("zoe", lib).map((p) => p.title), ["Pick 2"]);
});

test("only dislikes never ask, and a failed ask keeps the last answer and waits", async () => {
  for (const x of ["Swan", "Menu", "Drive"]) t.rate("sad", id(x), -1);
  assert.equal(t.due("sad", 1e12), false);
  t.rate("zoe", id("Menu"), 1);
  const later = 86_400_000 * 9;
  await t.refresh("zoe", lib, async () => { throw new Error("down"); }, later);
  assert.deepEqual(t.wanted("zoe", lib).map((p) => p.title), ["Pick 2"]);
  assert.equal(t.due("zoe", later + 1000), false);
  assert.equal(t.due("zoe", later + 86_400_001), true);
  await t.refresh("zoe", lib, async () => "not json", later + 86_400_001);
  assert.deepEqual(t.wanted("zoe", lib).map((p) => p.title), ["Pick 2"]);
});

test("the check names broken paths, missing details and unlisted videos", () => {
  const root = path.join(dir, "drive");
  const put = (p, s = "x") => { fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true }); fs.writeFileSync(path.join(root, p), s); };
  for (const p of ["Theatre/Good/Good.mp4", "Theatre/Good/Good.en.srt", "Theatre/New/New.mkv", "Theatre/Library/pictures/g.jpg", "Drive/mia/home.mp4", ".uploads/x.mp4"]) put(p);
  put("Theatre/Library/about/g.json", JSON.stringify({ directors: ["Zed"], description: "Quiet, at length.", cast: [{ name: "Ann" }], trivia: ["Shot in a week."] }));
  const good = { ...film("Good", ["Drama"], ["calm"]), file: "Theatre/Good/Good.mp4", description: "Quiet.", rating: "U", poster: "Theatre/Library/pictures/g.jpg", backdrop: "Theatre/Library/pictures/g.jpg", about: "Theatre/Library/about/g.json" };
  const save = (o) => put("Theatre/Library/library.json", typeof o === "string" ? o : JSON.stringify(o));
  save({ films: [good], series: [] });
  assert.deepEqual(checkLibrary(root), ["Not in the library: Theatre/New/New.mkv"]);
  save({ films: [good], rows: ["Drama", "Eerie"] });
  assert.deepEqual(checkLibrary(root), ['Nothing is in the row "Eerie"', "Not in the library: Theatre/New/New.mkv"]);
  save({ films: [good, { ...good, file: "Theatre/Gone/Gone.mp4", poster: "Theatre/Library/pictures/no.jpg", genres: [] }] });
  const said = checkLibrary(root).join("\n");
  assert.match(said, /Missing file: Theatre\/Gone\/Gone\.mp4/);
  assert.match(said, /Missing file: Theatre\/Library\/pictures\/no\.jpg/);
  assert.match(said, /Gone\/Gone\.mp4 has no genres/);
  save({ films: [{ ...good, rating: undefined }] });
  assert.match(checkLibrary(root).join("\n"), /Good\/Good\.mp4 has no rating/);
  save("{oops");
  assert.match(checkLibrary(root)[0], /can't be read/);
});
