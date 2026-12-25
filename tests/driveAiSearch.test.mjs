import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const { aiSearch, mark, checks, fromList } = await import(new URL("../lib/driveAiSearch.ts", import.meta.url));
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
  fs.mkdirSync(path.join(root, "Theatre/Library"), { recursive: true });
  fs.writeFileSync(path.join(root, "Theatre/Library/library.json"), JSON.stringify(lib, null, indent) + "\n");
  return { root, text: () => fs.readFileSync(path.join(root, "Theatre/Library/library.json"), "utf8") };
}
/** Which of the three questions it is, by the key its answer needs. */
const kind = (m) => /\{"(name|titles|checks)"/.exec(m[0].content)[1];
/** An AI that picks `items` from the list, remembers `titles`, and agrees with all but `not` when checking. */
const ai = ({ name = "", items = [], titles = [], not = [] }) => async (m) => JSON.stringify(
  { name: { name, items: items.map((n) => ({ n })) }, titles: { titles }, checks: { checks: m[1].content.split("\n").slice(2).map((l, i) => ({ n: i + 1, fits: !not.some((x) => l.includes(x)) })) } }[kind(m)]);

test("the words, and the name spelled right, stay on what was found and nothing else changes", async () => {
  const d = drive();
  const got = await aiSearch(d.root, "  Nolen ", ai({ name: "Christopher Nolan", items: [1, 99, "x", 1] }));
  assert.deepEqual(got, { ids: ["Inception/i.mkv"], words: ["nolen", "christopher nolan"] });
  const want = structuredClone(LIB);
  want.films[0].found = ["nolen", "christopher nolan"];
  want.films[2].found = ["al pacino"]; // an earlier search had it wrong
  assert.equal(d.text(), JSON.stringify(want, null, 2) + "\n");
  assert.deepEqual(fs.readdirSync(path.join(d.root, "Theatre/Library")), ["library.json"]);
});

test("a series is kept by its folder, and a one-line file stays one line", () => {
  const out = mark(JSON.stringify(LIB), { ids: ["Lost"], words: ["island"] });
  assert.deepEqual(JSON.parse(out).series[0].found, ["island"]);
  assert.ok(!out.includes("\n"));
});

test("no match, a broken answer or a failed call changes nothing", async () => {
  const d = drive();
  const was = d.text();
  assert.deepEqual((await aiSearch(d.root, "nolen", ai({}))).ids, []);
  for (const bad of [async () => "sorry", async () => '{"items":"1","titles":[],"checks":[]}', async () => { throw new Error("down"); }]) await assert.rejects(aiSearch(d.root, "nolen", bad));
  assert.equal(d.text(), was);
});

test("what it only remembers counts too, and nothing counts that the check turns down", async () => {
  const d = drive();
  const { ids, words } = await aiSearch(d.root, "pacino", ai({ name: "Al Pacino", items: [1], titles: ["The Heat (1995)", "Scarface", "Lost"], not: ["Inception"] }));
  assert.deepEqual(ids, ["Heat/h.mkv", "Lost"]);
  assert.deepEqual(words, ["pacino", "al pacino"]);
});

test("two different searches at once both stay, and the same one is asked once", async () => {
  const d = drive();
  let asked = 0;
  const ask = async (m) => { asked++; await new Promise((r) => setTimeout(r, 5)); return ai({ items: [1] })(m); };
  await Promise.all([aiSearch(d.root, "dreams", ask), aiSearch(d.root, "Dreams", ask), aiSearch(d.root, "leonardo", ask)]);
  assert.equal(asked, 6);
  assert.deepEqual(JSON.parse(d.text()).films[0].found.sort(), ["dreams", "leonardo"]);
});

test("thousands of titles are asked in parts, each answer about its own", async () => {
  const d = drive({ films: Array.from({ length: 900 }, (_, i) => ({ file: `${i}.mkv`, title: `Film ${i}` })) });
  const asked = { name: 0, titles: 0, checks: 0 };
  const { ids } = await aiSearch(d.root, "first", (m) => (asked[kind(m)]++, ai({ items: [1] })(m)));
  assert.deepEqual(asked, { name: 3, titles: 1, checks: 1 });
  assert.deepEqual(ids, ["0.mkv", "400.mkv", "800.mkv"]);
});

test("the questions hold titles, years and keywords, no paths", () => {
  const lib = readLibrary(drive({ ...LIB, films: [{ ...LIB.films[0], keywords: ["dreams", "Tom Hardy"] }, LIB.films[2]] }).root);
  for (const ask of [fromList, checks]) {
    const text = ask('a "quote"', lib).at(-1).content;
    assert.match(text, /1\. Inception \(2010\): dreams, Tom Hardy\n2\. Heat \(1995\)\n3\. Lost \[series\]/);
    assert.ok(!text.includes(".mkv"));
  }
});
