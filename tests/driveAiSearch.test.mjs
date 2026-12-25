import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const { aiSearch, mark, question } = await import(new URL("../lib/driveAiSearch.ts", import.meta.url));
const { readLibrary } = await import(new URL("../lib/driveLibrary.ts", import.meta.url));

const LIB = {
  films: [
    { file: "Inception/i.mkv", title: "Inception", year: 2010, own: { kept: true } },
    null,
    { file: "Heat/h.mkv", title: "Heat", year: 1995, found: ["al pacino", "nolen"] },
  ],
  series: [{ folder: "Lost", title: "Lost", seasons: [{ season: 1, episodes: [{ episode: 1, file: "Lost/1.mkv" }] }] }],
  extra: 1,
};
function drive(lib = LIB, indent = 2) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "drive-ai-"));
  fs.mkdirSync(path.join(root, "Library"));
  fs.writeFileSync(path.join(root, "Library/library.json"), JSON.stringify(lib, null, indent) + "\n");
  return { root, text: () => fs.readFileSync(path.join(root, "Library/library.json"), "utf8") };
}
const says = (o) => async () => JSON.stringify(o);

test("the words, and the name spelled right, stay on what was found and nothing else changes", async () => {
  const d = drive();
  const got = await aiSearch(d.root, "  Nolen ", says({ name: "Christopher Nolan", items: [1, 99, "x", 1] }));
  assert.deepEqual(got, { ids: ["Inception/i.mkv"], words: ["nolen", "christopher nolan"] });
  const want = structuredClone(LIB);
  want.films[0].found = ["nolen", "christopher nolan"];
  want.films[2].found = ["al pacino"]; // an earlier search had it wrong
  assert.equal(d.text(), JSON.stringify(want, null, 2) + "\n");
  assert.deepEqual(fs.readdirSync(path.join(d.root, "Library")), ["library.json"]);
});

test("a series is kept by its folder, and a one-line file stays one line", () => {
  const out = mark(JSON.stringify(LIB), { ids: ["Lost"], words: ["island"] });
  assert.deepEqual(JSON.parse(out).series[0].found, ["island"]);
  assert.ok(!out.includes("\n"));
});

test("no match, a broken answer or a failed call changes nothing", async () => {
  const d = drive();
  const was = d.text();
  assert.deepEqual((await aiSearch(d.root, "nolen", says({ name: "", items: [] }))).ids, []);
  for (const bad of [async () => "sorry", says({ items: "1" }), async () => { throw new Error("down"); }]) await assert.rejects(aiSearch(d.root, "nolen", bad));
  assert.equal(d.text(), was);
});

test("two different searches at once both stay, and the same one is asked once", async () => {
  const d = drive();
  let asked = 0;
  const ask = (n) => async () => { asked++; await new Promise((r) => setTimeout(r, 5)); return JSON.stringify({ items: [n] }); };
  await Promise.all([aiSearch(d.root, "dreams", ask(1)), aiSearch(d.root, "Dreams", ask(1)), aiSearch(d.root, "leonardo", ask(1))]);
  assert.equal(asked, 2);
  assert.deepEqual(JSON.parse(d.text()).films[0].found.sort(), ["dreams", "leonardo"]);
});

test("thousands of titles are asked in parts, each answer about its own", async () => {
  const films = Array.from({ length: 900 }, (_, i) => ({ file: `${i}.mkv`, title: `Film ${i}` }));
  const d = drive({ films });
  let asked = 0;
  const { ids } = await aiSearch(d.root, "first", async () => (asked++, JSON.stringify({ items: [1] })));
  assert.equal(asked, 3);
  assert.deepEqual(ids, ["0.mkv", "400.mkv", "800.mkv"]);
});

test("the question holds titles and years, no paths", () => {
  const text = question('a "quote"', readLibrary(drive().root)).at(-1).content;
  assert.match(text, /1\. Inception \(2010\)\n2\. Heat \(1995\)\n3\. Lost \[series\]/);
  assert.ok(!text.includes(".mkv"));
});
