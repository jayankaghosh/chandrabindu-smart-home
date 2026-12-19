// Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";

const { SETTINGS_GROUPS, visibleGroups, groupFromHash, sectionMatches } = await import("../lib/settingsGroups.ts");

test("a standard user only gets the Account group", () => {
  assert.deepEqual(visibleGroups(false).map((g) => g.id), ["account"]);
});

test("an admin gets every group, Account first", () => {
  const ids = visibleGroups(true).map((g) => g.id);
  assert.equal(ids[0], "account");
  assert.equal(ids.length, SETTINGS_GROUPS.length);
});

test("groupFromHash reads a known group and ignores the rest", () => {
  assert.equal(groupFromHash("#power", true), "power");
  assert.equal(groupFromHash("power", true), "power");
  assert.equal(groupFromHash("#nope", true), null);
  assert.equal(groupFromHash("", true), null);
});

test("groupFromHash refuses an admin group for a standard user", () => {
  assert.equal(groupFromHash("#power", false), null);
  assert.equal(groupFromHash("#account", false), "account");
});

test("search needs every word, matched against title, group and keywords", () => {
  const tariff = { title: "Electricity tariff", group: "Power & energy", keywords: "cost rate bill" };
  assert.equal(sectionMatches("tariff", tariff), true);
  assert.equal(sectionMatches("  BILL  ", tariff), true);
  assert.equal(sectionMatches("power cost", tariff), true);
  assert.equal(sectionMatches("power backup", tariff), false);
  assert.equal(sectionMatches("", tariff), true);
});

const { SETTINGS_SECTIONS, sectionInfo } = await import("../lib/settingsGroups.ts");

test("every group has a section and section titles are unique", () => {
  for (const g of SETTINGS_GROUPS) assert.ok(SETTINGS_SECTIONS.some((s) => s.group === g.id), g.id);
  assert.equal(new Set(SETTINGS_SECTIONS.map((s) => s.title)).size, SETTINGS_SECTIONS.length);
});

test("sectionInfo finds a section's group and its place in that group", () => {
  const info = sectionInfo("Electricity tariff");
  assert.equal(info.group, "power");
  assert.equal(typeof info.order, "number");
  assert.equal(sectionInfo("Nothing like this"), null);
});
