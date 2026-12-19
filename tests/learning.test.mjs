// Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// chatMemory keeps its files under <cwd>/data: run it in a scratch folder.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "learn-"));
process.chdir(dir);
const { applyMemoryUpdate, readCoreMemory, removeCoreItem } = await import(path.resolve(import.meta.dirname, "../lib/chatMemory.ts"));
const { learnMessages, readLearnReply } = await import(path.resolve(import.meta.dirname, "../lib/learnText.ts"));

test("the learning prompt carries the whole core memory, numbered, and only the last turns", () => {
  const history = Array.from({ length: 20 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `m${i}` }));
  const msgs = learnMessages("Chandrabindu", ["Hall AC is the big one", "Guests use the Lilac room"], history);
  const sys = msgs.filter((m) => m.role === "system").map((m) => m.content).join("\n");
  assert.match(sys, /1\. Hall AC is the big one/);
  assert.match(sys, /2\. Guests use the Lilac room/);
  assert.match(sys, /Chandrabindu/);
  assert.equal(msgs.filter((m) => m.role !== "system").length, 12);
  assert.equal(msgs.at(-1).content, "m19");
});

test("an empty core memory says so", () => {
  const sys = learnMessages("Home", [], [{ role: "user", content: "hi" }])[0].content;
  assert.match(sys, /nothing yet/i);
});

test("the model's answer becomes a reply plus core additions and removals", () => {
  assert.deepEqual(readLearnReply({ reply: "Got it.", add: ["Mum sleeps in the Lilac room"], remove: ["old fact"] }), {
    reply: "Got it.",
    add: ["Mum sleeps in the Lilac room"],
    remove: ["old fact"],
  });
  assert.deepEqual(readLearnReply(null), { reply: "Sorry, I didn't catch that. Try again?", add: [], remove: [] });
  assert.deepEqual(readLearnReply({ reply: "", add: "x", remove: [1, "y"] }), { reply: "Done.", add: [], remove: ["y"] });
});

test("deleting one core item removes exactly that item", () => {
  applyMemoryUpdate("admin", { add: ["Hall AC is the big one", "Hall AC filter cleaned in May"], scope: "core" }, { isAdmin: true });
  assert.equal(readCoreMemory().length, 2);
  assert.deepEqual(removeCoreItem("Hall AC is the big one"), ["Hall AC filter cleaned in May"]);
  assert.deepEqual(removeCoreItem("not there"), ["Hall AC filter cleaned in May"]);
});
