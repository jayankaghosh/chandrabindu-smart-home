// Run: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const { REALTIME_MODELS, isRealtimeVoice } = await import("../lib/realtimeModels.ts");
const { DEFAULT_REALTIME_MODEL, upgradeRealtimeModel } = await import("../lib/config.ts");
const { getVoiceSample, sampleLine } = await import("../lib/voiceSample.ts");

test("the default model is gpt-realtime-2.1 and the list offers 2.1 and 2.1-mini", () => {
  assert.equal(DEFAULT_REALTIME_MODEL, "gpt-realtime-2.1");
  assert.deepEqual(REALTIME_MODELS.map((m) => m.value), ["gpt-realtime-2.1", "gpt-realtime-2.1-mini"]);
});

test("models shutting down move to their replacement; anything else is kept", () => {
  assert.equal(upgradeRealtimeModel("gpt-realtime"), "gpt-realtime-2.1");
  assert.equal(upgradeRealtimeModel("gpt-realtime-2025-08-28"), "gpt-realtime-2.1");
  assert.equal(upgradeRealtimeModel("gpt-realtime-mini"), "gpt-realtime-2.1-mini");
  assert.equal(upgradeRealtimeModel("gpt-realtime-mini-2025-12-15"), "gpt-realtime-2.1-mini");
  assert.equal(upgradeRealtimeModel("gpt-realtime-2.1-mini"), "gpt-realtime-2.1-mini");
  assert.equal(upgradeRealtimeModel("some-future-model"), "some-future-model");
  assert.equal(upgradeRealtimeModel(""), "gpt-realtime-2.1");
  assert.equal(upgradeRealtimeModel(undefined), "gpt-realtime-2.1");
});

test("only known voice names are accepted (they become file names)", () => {
  assert.equal(isRealtimeVoice("marin"), true);
  assert.equal(isRealtimeVoice("../config"), false);
  assert.equal(isRealtimeVoice("Marin"), false);
});

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "vs-"));
}

// A stand-in for OpenAI's Realtime socket: records what is sent and replies
// with two audio chunks, or with an error.
function fakeSocket({ fail } = {}) {
  const made = [];
  class FakeWS {
    constructor(url, protocols) {
      this.url = url;
      this.protocols = protocols;
      this.sent = [];
      made.push(this);
      setTimeout(() => this.onopen?.(), 0);
    }
    send(raw) {
      const msg = JSON.parse(raw);
      this.sent.push(msg);
      if (msg.type !== "response.create") return;
      const emit = (m) => this.onmessage?.({ data: JSON.stringify(m) });
      if (fail) return emit({ type: "error", error: { message: fail } });
      emit({ type: "response.output_audio.delta", delta: Buffer.from([1, 2]).toString("base64") });
      emit({ type: "response.output_audio.delta", delta: Buffer.from([3, 4]).toString("base64") });
      emit({ type: "response.done" });
    }
    close() {
      this.closed = true;
    }
  }
  return { FakeWS, made };
}

test("a sample is spoken once by the realtime model, saved as WAV, then served from disk", async () => {
  const dir = tmp();
  const { FakeWS, made } = fakeSocket();
  const opts = { dir, model: "gpt-realtime-2.1", WebSocketImpl: FakeWS };
  const a = await getVoiceSample("cedar", "sk-test", opts);
  const b = await getVoiceSample("cedar", "sk-test", opts);
  assert.equal(made.length, 1);
  const ws = made[0];
  assert.equal(ws.url, "wss://api.openai.com/v1/realtime?model=gpt-realtime-2.1");
  assert.deepEqual(ws.protocols, ["realtime", "openai-insecure-api-key.sk-test"]);
  assert.equal(ws.sent[0].type, "session.update");
  assert.equal(ws.sent[0].session.audio.output.voice, "cedar");
  assert.equal(ws.sent[1].item.content[0].text, sampleLine("cedar"));
  assert.equal(ws.closed, true);
  // 44-byte WAV header (mono 16-bit 24 kHz) then the PCM chunks in order.
  assert.equal(a.subarray(0, 4).toString(), "RIFF");
  assert.equal(a.readUInt32LE(24), 24000);
  assert.deepEqual([...a.subarray(44)], [1, 2, 3, 4]);
  assert.deepEqual([...b], [...a]);
  assert.ok(fs.existsSync(path.join(dir, "cedar.wav")));
});

test("an unknown voice is refused without opening a connection", async () => {
  const { FakeWS, made } = fakeSocket();
  await assert.rejects(getVoiceSample("../x", "sk-test", { dir: tmp(), model: "m", WebSocketImpl: FakeWS }), /voice/i);
  assert.equal(made.length, 0);
});

test("an OpenAI error is passed on and nothing is saved", async () => {
  const dir = tmp();
  const { FakeWS } = fakeSocket({ fail: "Incorrect API key" });
  await assert.rejects(getVoiceSample("marin", "bad", { dir, model: "m", WebSocketImpl: FakeWS }), /Incorrect API key/);
  assert.equal(fs.existsSync(path.join(dir, "marin.wav")), false);
});

test("the sample line names the voice", () => {
  assert.match(sampleLine("marin"), /Marin/);
});
