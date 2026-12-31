// "Open in the app" shows only where it can work, and its link carries the hub and the code whole.
import test from "node:test";
import assert from "node:assert/strict";
import { appLink, appPhone } from "../lib/games/appLink.ts";

const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15";

test("phones and tablets get the button, computers and the app itself don't", () => {
  assert.equal(appPhone(ANDROID, 5), "android");
  assert.equal(appPhone(IPHONE, 5), "iphone");
  assert.equal(appPhone(MAC, 5), "iphone", "an iPad");
  assert.equal(appPhone(MAC, 0), null);
  assert.equal(appPhone(`${ANDROID} ChandrabinduApp`, 5), null);
  assert.equal(appPhone(`${IPHONE} ChandrabinduApp`, 5), null);
});

test("the iPhone link gives back the same hub and code", () => {
  const u = new URL(appLink("iphone", "http://192.168.68.68:3000", "0412"));
  assert.equal(u.protocol + u.host, "chandrabindu:play");
  assert.equal(u.searchParams.get("hub"), "http://192.168.68.68:3000");
  assert.equal(u.searchParams.get("c"), "0412");
});

test("the Android link names the app and falls back to this page", () => {
  const [where, extra] = appLink("android", "http://192.168.68.68", "1234").split("#");
  assert.equal(where, "intent://play?hub=http%3A%2F%2F192.168.68.68&c=1234");
  const parts = extra.split(";");
  assert.deepEqual([parts[0], parts[1], parts[2], parts[4]], ["Intent", "scheme=chandrabindu", "package=com.chandrabindu.home", "end"]);
  assert.equal(decodeURIComponent(parts[3].replace("S.browser_fallback_url=", "")), "http://192.168.68.68/play?c=1234&web=1");
});
