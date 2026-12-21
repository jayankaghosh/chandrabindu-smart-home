// Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import { ipInCidr, lanSubnets, isHomeAddress, lanUrlFrom } from "../lib/lanNet.ts";

const fixture = {
  wlx: [{ family: "IPv4", address: "192.168.68.68", netmask: "255.255.252.0", internal: false }],
  tailscale0: [{ family: "IPv4", address: "100.105.37.38", netmask: "255.255.255.255", internal: false }],
  lo: [{ family: "IPv4", address: "127.0.0.1", netmask: "255.0.0.0", internal: true }],
};

test("ipInCidr", () => {
  assert.equal(ipInCidr("192.168.69.10", "192.168.68.0/22"), true);
  assert.equal(ipInCidr("192.168.72.1", "192.168.68.0/22"), false);
  assert.equal(ipInCidr("::ffff:192.168.68.5", "192.168.68.0/22"), true);
});

test("lanSubnets skips loopback and tailscale, honours override", () => {
  assert.deepEqual(lanSubnets(fixture), ["192.168.68.0/22"]);
  assert.deepEqual(lanSubnets(fixture, "10.0.0.0/8"), ["10.0.0.0/8"]);
});

test("isHomeAddress", () => {
  const s = ["192.168.68.0/22"];
  assert.equal(isHomeAddress("192.168.68.20", s, false), true);
  assert.equal(isHomeAddress("127.0.0.1", s, false), false);
  assert.equal(isHomeAddress("100.101.1.2", s, false), false);
  assert.equal(isHomeAddress(null, s, false), false);
  assert.equal(isHomeAddress(null, s, true), true);
});

test("lanUrlFrom", () => {
  assert.equal(lanUrlFrom(fixture), "http://192.168.68.68");
  assert.equal(lanUrlFrom(fixture, "http://hub.lan"), "http://hub.lan");
});
