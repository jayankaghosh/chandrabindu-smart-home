// About, in the player: what a film or episode is, who made it and who is in it, from one small file per title.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { aboutVideo, checkAbout } from "../lib/driveAbout.ts";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "about-"));
const put = (p, s = "x") => { fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true }); fs.writeFileSync(path.join(root, p), typeof s === "string" ? s : JSON.stringify(s)); };
const dir = "Theatre/Library/about", face = "Theatre/Library/people/ann-lee.jpg";
const many = (n, word) => Array.from({ length: n }, (_, i) => `${word} ${i + 1}`);
put(face);
put("Theatre/Library/library.json", {
  films: [
    { file: "Theatre/A/a.mkv", title: "A", year: 1999, description: "Short.", about: `${dir}/a.json` },
    { file: "Theatre/B/b.mkv", title: "B", year: 2001, description: "Only the short one." },
    { file: "Theatre/C/c.mkv", title: "C", year: 2002, about: "Theatre/Library/about/../../../secret.json" },
  ],
  series: [{ folder: "Theatre/S", title: "S", year: 2004, description: "The show.", about: `${dir}/s.json`, seasons: [
    { season: 1, episodes: [{ episode: 1, title: "One", file: "Theatre/S/1.mkv", description: "First." }] },
    { season: 2, episodes: [{ episode: 1, title: "Two", file: "Theatre/S/2.mkv", description: "Second." }] },
  ] }],
});
put(`${dir}/a.json`, { directors: ["Zed"], description: "Long.", cast: [{ name: "Ann Lee", character: "Ann", photo: face }, { name: "Bo" }, { character: "Nobody" }], trivia: many(12, "Fact") });
put(`${dir}/s.json`, {
  directors: ["Show Runner"], trivia: many(9, "Show"),
  cast: [{ name: "Ann Lee", photo: face }, { name: "Late", from: "2x1" }],
  episodes: { "1x1": { year: 2005, directors: ["Pilot Director"], description: "First, longer.", cast: [{ name: "Guest" }], trivia: many(2, "Own") } },
});

test("a film's own file fills it in, with ten pieces of trivia at most", () => {
  const a = aboutVideo(root, "Theatre/A/a.mkv");
  assert.deepEqual({ ...a, trivia: a.trivia.length }, { title: "A", year: 1999, directors: ["Zed"], description: "Long.", cast: [{ name: "Ann Lee", character: "Ann", photo: face }, { name: "Bo" }], trivia: 10 });
});

test("without a file, or with one outside the folder, what the library says is shown", () => {
  assert.deepEqual(aboutVideo(root, "Theatre/B/b.mkv"), { title: "B", year: 2001, directors: [], description: "Only the short one.", cast: [], trivia: [] });
  assert.equal(aboutVideo(root, "Theatre/C/c.mkv").title, "C");
  assert.equal(aboutVideo(root, "mia/home.mp4"), null);
});

test("an episode has its own words first, and nobody who hasn't come in yet", () => {
  const one = aboutVideo(root, "Theatre/S/1.mkv");
  assert.deepEqual([one.year, one.directors, one.description], [2005, ["Pilot Director"], "First, longer."]);
  assert.deepEqual(one.cast.map((c) => c.name), ["Ann Lee", "Guest"]);
  assert.deepEqual([one.trivia[0], one.trivia[2], one.trivia.length], ["Own 1", "Show 1", 10]);
  const two = aboutVideo(root, "Theatre/S/2.mkv");
  assert.deepEqual([two.year, two.description, two.cast.map((c) => c.name)], [2004, "Second.", ["Ann Lee", "Late"]]);
});

test("the check names what About is missing", () => {
  assert.deepEqual(checkAbout(root, { title: "B" }, "B"), ["B has no about"]);
  assert.deepEqual(checkAbout(root, { about: `${dir}/none.json` }, "N"), [`N: ${dir}/none.json can't be read`]);
  put(`${dir}/bad.json`, { description: "x", cast: [{ name: "Ann", photo: "Theatre/Library/people/no.jpg" }], trivia: [] });
  assert.deepEqual(checkAbout(root, { about: `${dir}/bad.json` }, "Bad"), ["Bad's about has no directors", "Bad's about has no trivia", "Missing file: Theatre/Library/people/no.jpg"]);
  const series = { about: `${dir}/s.json`, seasons: [{ season: 1, episodes: [{ episode: 1 }, { episode: 2 }] }] };
  assert.deepEqual(checkAbout(root, series, "S"), ["S's about has no description", "S's about has nothing on 1x2"]);
});
