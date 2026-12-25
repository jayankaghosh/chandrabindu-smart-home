// What a person must agree to before a film or series starts: chosen by a file on the hub, remembered per person.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { agree, parseConfirmations, pending, toBlocks } from "../lib/confirmations.ts";
import { parseLibrary } from "../lib/driveLibrary.ts";

process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "confirm-")));
const FILE = "data/confirmations.json";
const library = parseLibrary(JSON.stringify({
  films: [
    { file: "Dark/film.mkv", title: "Dark <1>", rating: "a", warnings: ["strong violence", "gore", "sex"], genres: ["Thriller"] },
    { file: "Mild/film.mkv", title: "Mild", rating: "U" },
    { file: "Unrated/film.mkv", title: "Unrated" },
  ],
  series: [{ folder: "Show", title: "Show", rating: "18+", seasons: [{ season: 1, episodes: [{ episode: 1, file: "Show/1.mkv" }, { episode: 2, file: "Show/2.mkv" }] }] }],
}));
const ids = (user, video) => pending(user, library, video).map((c) => c.id);
const write = (confirmations) => fs.writeFileSync(FILE, JSON.stringify({ confirmations }));
const rule = (id, when, more) => ({ id, when, title: "T", html: "<p>Hi</p>", accept: "Yes", deny: "No", ...more });

test("adult films and series ask first, and the file to change that is made by itself", () => {
  const [c] = pending("mia", library, "Dark/film.mkv");
  assert.equal(c.id, "adult-18");
  const text = c.blocks.flatMap((b) => b.runs ?? []).map((r) => r.text).join("");
  assert.match(text, /Dark <1> is rated a because of strong violence, gore and sex\./);
  assert.match(text, /18 or older/);
  assert.deepEqual(c.blocks[0], { type: "image", src: "/confirmations/18.png", width: 96, align: "center", alt: "18+" });
  assert.deepEqual([c.accept, c.deny], ["I am 18 or older", "Go back"]);
  assert.deepEqual(ids("mia", "Mild/film.mkv"), []);
  assert.deepEqual(ids("mia", "Unrated/film.mkv"), []);
  assert.deepEqual(ids("mia", "Family/birthday.mp4"), [], "someone's own video");
  assert.deepEqual(parseConfirmations(fs.readFileSync(FILE, "utf8")).wrong, []);
});

test("an answer counts for that person alone: once per film, once for a whole series", () => {
  assert.equal(agree("mia", library, "Dark/film.mkv", "adult-18"), true);
  assert.deepEqual(ids("mia", "Dark/film.mkv"), []);
  assert.deepEqual(ids("ravi", "Dark/film.mkv"), ["adult-18"]);
  assert.deepEqual(ids("mia", "Show/2.mkv"), ["adult-18"], "another title");
  agree("mia", library, "Show/1.mkv", "adult-18");
  assert.deepEqual(ids("mia", "Show/2.mkv"), []);
  assert.equal(agree("mia", library, "Mild/film.mkv", "adult-18"), false, "nothing was asked");
  assert.equal(agree("mia", library, "Dark/film.mkv", "made-up"), false);
});

test("a change to the file counts at the next play, several can be asked in order", () => {
  write([rule("one", { titles: ["mild"] }, { accept: "Watch {title}", html: "<h2>Hi</h2>" }), rule("two", { titles: ["Mild/film.mkv"], kinds: ["film"] }), rule("three", { genres: ["thriller"] }), rule("all", {})]);
  const asked = pending("mia", library, "Mild/film.mkv");
  assert.deepEqual(asked.map((c) => c.id), ["one", "two", "all"]);
  assert.equal(asked[0].accept, "Watch Mild");
  agree("mia", library, "Mild/film.mkv", "one");
  assert.deepEqual(ids("mia", "Mild/film.mkv"), ["two", "all"]);
  assert.deepEqual(ids("mia", "Dark/film.mkv"), ["three", "all"]);
  write([]);
  assert.deepEqual(ids("ravi", "Dark/film.mkv"), [], "an emptied list asks nothing");
});

test("a broken file keeps what it last said, and what is wrong is named", () => {
  write([rule("kept", {})]);
  assert.deepEqual(ids("mia", "Mild/film.mkv"), ["kept"]);
  fs.writeFileSync(FILE, "{ oops");
  const was = console.error; console.error = () => {};
  assert.deepEqual(ids("mia", "Mild/film.mkv"), ["kept"]);
  console.error = was;
  const { rules, wrong } = parseConfirmations(JSON.stringify({ confirmations: [rule("ok", {}), rule("ok", {}), rule("typo", { rating: ["A"] }), { id: "x" }] }));
  assert.deepEqual(rules.map((r) => r.id), ["ok"]);
  assert.ok(wrong.includes("ok has the id of another one") && wrong.includes("typo has a when it can't use: rating") && wrong.includes("x has no accept"));
});

test("the message's HTML becomes plain blocks, and nothing that could run survives", () => {
  assert.deepEqual(toBlocks('<h2>Big</h2><p style="text-align:center">a <b>b</b> &amp; <i style="color:#f00">c</i></p><ol><li>x</li><li>y</li></ol>'), [
    { type: "text", size: "large", align: "left", runs: [{ text: "Big", bold: true }] },
    { type: "text", size: "normal", align: "center", runs: [{ text: "a " }, { text: "b", bold: true }, { text: " & " }, { text: "c", italic: true, color: "#f00" }] },
    { type: "text", size: "normal", align: "left", bullet: "1.", runs: [{ text: "x" }] },
    { type: "text", size: "normal", align: "left", bullet: "2.", runs: [{ text: "y" }] },
  ]);
  assert.deepEqual(toBlocks('<script>alert(1)</script><img src="javascript:alert(1)"><img src="//evil.example/x.png"><img src="/../x.png"><a href="javascript:1">ok</a>'), [
    { type: "text", size: "normal", align: "left", runs: [{ text: "ok" }] },
  ]);
  assert.equal(toBlocks('<img src="mine.png">')[0].src, "/api/confirmations/mine.png");
});
