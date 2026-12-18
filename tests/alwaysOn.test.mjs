// Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { Gateway } = require("../device-gateway/src/gateway.js");

function gw() {
  const g = new Gateway();
  const sent = [];
  for (const id of ["plug", "panel"]) g.connections.set(id, { command: async (cmds) => sent.push([id, cmds]) });
  g.alwaysOn = [
    { deviceId: "panel", code: "switch_2", kind: "lifeline" },
    { deviceId: "plug", code: "switch_1", kind: "mains" },
  ];
  return { g, sent };
}

test("the mains and the lifeline can't be turned off from any ordinary path", async () => {
  const { g, sent } = gw();
  await assert.rejects(g.command("plug", [{ code: "switch_1", value: false }]));
  await assert.rejects(g.command("panel", [{ code: "switch_2", value: false }]));
  await g.command("plug", [{ code: "switch_1", value: true }]);
  assert.equal(sent.length, 1);
});

test("the superadmin's override turns the mains off and holds it off, but never the lifeline", async () => {
  const { g, sent } = gw();
  await g.command("plug", [{ code: "switch_1", value: false }], { allowMainsOff: true });
  assert.deepEqual(sent, [["plug", [{ code: "switch_1", value: false }]]]);
  assert.equal(g.deliberateOff.has("plug::switch_1"), true);
  await assert.rejects(g.command("panel", [{ code: "switch_2", value: false }], { allowMainsOff: true }));
});
