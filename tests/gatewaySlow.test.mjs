// Run: node --test tests/
// One slow panel must not make the app give up on the gateway, and so on every other panel.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

const hits = [];
const server = http.createServer((req, res) => {
  hits.push(req.url);
  if (req.url.includes("/slow")) return; // never answers
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({ connected: true, status: { switch_1: true } }));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const { port } = server.address();
process.env.GATEWAY_URL = `http://127.0.0.1:${port}`;
const { deviceWait, gatewayCommand, gatewayGetStatus, GatewayUnavailable } = await import("../lib/gateway.ts");
deviceWait.ms = 100;

const fails = async (p) => p.then(() => assert.fail("did not throw"), (e) => e);
const on = [{ code: "switch_1", value: true }];

test("a panel that does not answer fails alone", async () => {
  for (const ask of [() => gatewayGetStatus("slow", true), () => gatewayCommand("slow", on)]) {
    const e = await fails(ask());
    assert.ok(!(e instanceof GatewayUnavailable), "must not fall back to a direct connection");
    assert.match(e.message, /not reachable/);
  }
  assert.deepEqual(await gatewayGetStatus("other"), [{ code: "switch_1", value: true }]);
  await gatewayCommand("other", on);
  assert.equal(hits.filter((u) => u === "/command/slow").length, 1); // sent once
});

test("a gateway that is gone is skipped for a while", async () => {
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  assert.ok((await fails(gatewayGetStatus("other"))) instanceof GatewayUnavailable);
  assert.ok((await fails(gatewayCommand("other", on))) instanceof GatewayUnavailable);
});
