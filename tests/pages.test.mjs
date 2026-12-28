import assert from "node:assert/strict";
import test from "node:test";
import { back, controlUrl, driveUrl, fileKey, go, leave, parentOf, placeUrl, readDrive, readPlace, safeNext, setHomeUrl, signInUrl, swap, theatreUrl, up } from "../components/pages.ts";

test("every page's address reads back as that page", () => {
  for (const k of ["home", "favourites", "rooms", "tvs", "routines", "automations", "shortcuts", "switchGroups", "schedules", "usage", "screensaver", "insights", "voice", "learn", "drive", "share", "goodnight"])
    assert.deepEqual(readPlace(placeUrl({ k })), { k }, k);
  for (const page of ["home", "search", "films", "series", "show", "play"])
    assert.deepEqual(readPlace(new URL(theatreUrl(page, "A/b c.mkv"), "http://h").pathname), { k: "theatre", page }, page);
  assert.equal(placeUrl({ k: "home" }), "/home");
  assert.deepEqual(readPlace("/"), { k: "home" });
  assert.deepEqual(readPlace(placeUrl({ k: "room", roomId: "a/b %" })), { k: "room", roomId: "a/b %" });
});

test("an address says which film without naming it, and no two share a key", () => {
  assert.equal(theatreUrl("play", "Films/Sholay (1975)/शोले.mkv"), theatreUrl("play", "Films/Sholay (1975)/शोले.mkv"));
  assert.match(theatreUrl("play", "Films/Sholay (1975)/शोले.mkv"), /^\/theatre\/play\?v=[a-z0-9]{14}$/);
  const paths = Array.from({ length: 200_000 }, (_, i) => `Films/Film ${i % 1000}/Season ${i % 7}/E${i}.mkv`);
  assert.equal(new Set(paths.map(fileKey)).size, paths.length);
});

test("an address with no page behind it is refused", () => {
  for (const bad of ["/nope", "/home/x", "/rooms/a/b", "/theatre/nope", "/theatre/photos", "/routines/x", "/drive/other", "/%E0%A4%A", "/constructor", "/share", "/room"]) assert.equal(readPlace(bad), null, bad);
});

test("a folder keeps its odd characters, and up stops at the top", () => {
  const path = "joy/100% #1? & क/x";
  assert.deepEqual(readDrive(driveUrl("others", path)), { scope: "others", path });
  assert.deepEqual(readDrive("/drive"), { scope: "mine", path: "" });
  assert.equal(readDrive("/rooms"), null);
  assert.equal(parentOf(driveUrl("theatre", "Theatre/Lost/S1")), "/drive/theatre/Theatre/Lost");
  assert.equal(parentOf("/drive/theatre/Theatre/Lost"), "/drive/theatre");
  assert.equal(parentOf("/drive/mine/Drive/Joy/Trip/Day"), "/drive/mine/Drive/Joy/Trip");
  for (const p of ["/drive", "/drive/mine", "/drive/mine/Drive/Joy", "/drive/others", "/drive/theatre"]) assert.equal(parentOf(p), "/home", p);
  assert.deepEqual(readDrive("/drive/shared"), { scope: "others", path: "" });
  assert.equal(parentOf("/drive/mine/Drive/Joy/Trip"), "/drive/mine");
  assert.equal(parentOf("/rooms/a"), "/rooms");
  assert.equal(parentOf("/usage"), "/home");
});

test("signing in returns to the page asked for, and never to another site", () => {
  const url = "/theatre/play?v=Films%2FA.mkv";
  assert.equal(safeNext(new URL(signInUrl(url), "http://h").searchParams.get("next")), url);
  assert.equal(signInUrl("/"), "/login");
  for (const bad of [null, "", "//evil.com", "/\\evil.com", "/\t/evil.com", "https://evil.com", "javascript:alert(1)", "/api/backup", "/login"]) assert.equal(safeNext(bad), "/", String(bad));
});

test("pages push, and closing goes back only to where it was opened from", (t) => {
  let backs = 0;
  const stack = [];
  const at = (url) => { globalThis.location = new URL(url, "http://h"); };
  globalThis.history = {
    state: null,
    pushState(s, _t, url) { stack.push(url); this.state = s; at(url); },
    replaceState(s, _t, url) { this.state = s; at(url); },
    back() { backs++; },
  };
  t.mock.timers.enable({ apis: ["Date"], now: 10_000 });
  at("/rooms/a");
  up("/rooms"); // opened by its address: nothing of ours to go back to
  assert.deepEqual([backs, stack], [0, ["/rooms"]]);
  go("/rooms");
  assert.equal(stack.length, 1, "the page already shown isn't pushed again");
  go("/rooms/b");
  up("/rooms");
  up("/rooms");
  assert.equal(backs, 1, "a double press goes back once");
  t.mock.timers.tick(1000);
  go("/theatre/play?v=1");
  swap("/theatre/play?v=2");
  leave("/theatre");
  assert.equal(backs, 2);
  history.state = null;
  leave("/theatre");
  assert.equal(location.pathname, "/theatre");
  t.mock.timers.tick(1000);
  go("/drive");
  back("/home");
  assert.equal(backs, 3, "Back returns to Theatre when its menu opened the Drive");
  setHomeUrl("/drive/mine/joy");
  assert.equal(controlUrl(), "/home");
  setHomeUrl("/rooms/a");
  assert.equal(controlUrl(), "/rooms/a");
  history.state = null;
  back("/home");
  assert.equal(location.pathname, "/home");
});
