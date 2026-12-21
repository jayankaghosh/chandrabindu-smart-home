import test from "node:test";
import assert from "node:assert/strict";
import { injectLanCandidates, lanCandidateCopy } from "../lib/shareSdp.ts";

test("injectLanCandidates copies .local candidates with the real ip", () => {
  const local = "a=candidate:1 1 udp 2122260223 5f1c-uuid.local 54400 typ host generation 0";
  const plain = "a=candidate:2 1 udp 2122194687 192.168.68.20 54401 typ host generation 0";
  const sdp = ["v=0", "m=application 9 UDP/DTLS/SCTP webrtc-datachannel", local, plain, "a=end-of-candidates", ""].join("\r\n");
  const out = injectLanCandidates(sdp, "192.168.68.40");
  const lines = out.split("\r\n");
  const i = lines.indexOf(local);
  assert.ok(i > 0);
  assert.equal(lines[i + 1], local.replace("5f1c-uuid.local", "192.168.68.40"));
  assert.equal(lines.filter((l) => l === plain).length, 1);
  assert.equal(lines[i + 2], plain);
  assert.ok(out.endsWith("\r\n"));
  assert.ok(!/[^\r]\n/.test(out));
});

test("lanCandidateCopy", () => {
  assert.equal(
    lanCandidateCopy("candidate:1 1 udp 2122260223 abc.local 54400 typ host", "192.168.68.40"),
    "candidate:1 1 udp 2122260223 192.168.68.40 54400 typ host",
  );
  assert.equal(lanCandidateCopy("candidate:1 1 udp 2122260223 192.168.68.20 54400 typ host", "192.168.68.40"), null);
});
