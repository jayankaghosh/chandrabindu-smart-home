import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as m from "./mkvFixture.mjs";
import { mp4Head } from "../lib/mkvMp4.ts";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mkv-mp4-"));
async function head(bytes) {
  const f = path.join(tmp, "a.mkv");
  fs.writeFileSync(f, bytes);
  const fh = await fs.promises.open(f);
  try { return await mp4Head(fh, bytes.length); } finally { await fh.close(); }
}
async function shown(bytes) {
  const h = await head(bytes);
  assert.ok(h, "handled");
  const r = m.readMp4(Buffer.concat([h, bytes]));
  assert.deepEqual(r.top, ["ftyp", "moov", "mdat"]);
  assert.ok(r.mdat.equals(bytes), "the MKV itself is untouched");
  return r.tracks;
}
function same(got, want, tolerance = 2) {
  assert.equal(got.length, want.length);
  got.forEach((s, i) => {
    assert.ok(s.data.equals(want[i].data), `sample ${i} bytes`);
    assert.ok(Math.abs(s.ms - want[i].ms) <= tolerance, `sample ${i} at ${s.ms}, wanted ${want[i].ms}`);
    assert.equal(s.key, want[i].key, `sample ${i} keyframe`);
  });
}

for (const [name, wrap] of [["SimpleBlocks", m.simple], ["BlockGroups", m.group]]) {
  test(`every sample is its MKV block: ${name}`, async () => {
    const f = m.film({ wrap });
    const [v, a] = await shown(f.bytes);
    assert.deepEqual([v.kind, v.entry, a.kind, a.entry], ["vide", "hvc1", "soun", "mp4a"]);
    assert.ok(v.boxes.hvcC.equals(m.HVCC));
    assert.ok(a.boxes.esds.includes(m.ASC));
    same(v.samples, f.video, 0.01);
    same(a.samples, f.audio);
  });
}

test("H.264 is an avc1 entry", async () => {
  const [v] = await shown(m.film({ tracks: [m.videoTrack({ codec: "V_MPEG4/ISO/AVC" }), m.audioTrack()] }).bytes);
  assert.equal(v.entry, "avc1");
  assert.ok(v.boxes.avcC.equals(m.HVCC));
});

test("delayed audio starts late", async () => {
  const f = m.film({ audioDelay: 500 });
  same((await shown(f.bytes))[1].samples, f.audio);
});

test("uneven frame times are kept", async () => {
  const video = [0, 40, 95, 300, 301, 2000].map((ms, i) => ({ ms, key: i === 0, data: m.frame() }));
  const bytes = m.mkv([m.videoTrack({ fps: 0 })], [m.cluster(0, ...video.map((f) => m.simple(1, f.ms, f.data, f.key)))]);
  same((await shown(bytes))[0].samples, video, 0.02);
});

for (const kind of ["xiph", "ebml", "fixed"]) {
  test(`laced audio: ${kind}`, async () => {
    const audio = Array.from({ length: 32 }, (_, i) => ({ data: m.frame(kind === "fixed" ? 300 : 200 + ((i * 97) % 400)), ms: (i * 1024) / 48, key: true }));
    const v = m.frame();
    const blocks = [0, 8, 16, 24].map((i) => m.laced(2, Math.round(audio[i].ms), audio.slice(i, i + 8).map((x) => x.data), kind));
    const [, a] = await shown(m.mkv([m.videoTrack(), m.audioTrack()], [m.cluster(0, m.simple(1, 0, v), ...blocks)]));
    same(a.samples, audio);
  });
}

test("audio stays in file order when a lace runs past the next block's time", async () => {
  const a = Array.from({ length: 6 }, () => m.frame());
  const blocks = [m.laced(2, 0, a.slice(0, 4), "xiph"), m.simple(2, 62, a[4]), m.simple(2, 63, a[5])];
  const [, t] = await shown(m.mkv([m.videoTrack(), m.audioTrack()], [m.cluster(0, m.simple(1, 0, m.frame()), ...blocks)]));
  assert.equal(t.samples[0].ms, 0);
  t.samples.forEach((s, i) => {
    assert.ok(s.data.equals(a[i]));
    assert.ok(!i || s.ms >= t.samples[i - 1].ms, `sample ${i} goes back`);
  });
});

test("the audio is the one a player starts with: the first default track, else the first; refused unless it is AAC", async () => {
  const other = (o) => m.audioTrack({ no: 3, codec: "A_EAC3", ...o });
  const off = { extra: [m.el("88", 0)] };
  const film = (...audio) => m.film({ tracks: [m.videoTrack(), ...audio] });
  // Not marked means default in MKV.
  for (const f of [film(m.audioTrack(), other()), film(other(off), m.audioTrack()), film(m.audioTrack(off), other(off))])
    same((await shown(f.bytes))[1].samples, f.audio);
  for (const f of [film(other()), film(other(), m.audioTrack()), film(m.audioTrack(off), other()), film(other(off), m.audioTrack(off))])
    assert.equal(await head(f.bytes), null);
});

test("a film with no audio works", async () => {
  const f = m.film({ tracks: [m.videoTrack()] });
  const t = await shown(f.bytes);
  assert.equal(t.length, 1);
  same(t[0].samples, f.video, 0.01);
});

test("colours are copied, HDR light levels included", async () => {
  const fl = (n) => { const b = Buffer.alloc(4); b.writeFloatBE(n); return b; };
  const mastering = m.el("55d0", ...[["55d1", 0.68], ["55d2", 0.32], ["55d3", 0.265], ["55d4", 0.69], ["55d5", 0.15], ["55d6", 0.06],
    ["55d7", 0.3127], ["55d8", 0.329], ["55d9", 1000], ["55da", 0.005]].map(([id, v]) => m.el(id, fl(v))));
  const colour = [m.el("55b1", 9), m.el("55b9", 1), m.el("55ba", 16), m.el("55bb", 9), m.el("55bc", 1000), m.el("55bd", 400), mastering];
  const [v] = await shown(m.film({ tracks: [m.videoTrack({ colour }), m.audioTrack()] }).bytes);
  assert.equal(v.boxes.colr.toString("hex"), Buffer.from("nclx").toString("hex") + "00090010000900");
  assert.equal(v.boxes.clli.toString("hex"), "03e80190");
  const md = v.boxes.mdcv;
  assert.deepEqual(Array.from({ length: 8 }, (_, i) => md.readUInt16BE(i * 2)), [13250, 34500, 7500, 3000, 34000, 16000, 15635, 16450]);
  assert.deepEqual([md.readUInt32BE(16), md.readUInt32BE(20)], [10000000, 50]);
  assert.equal((await shown(m.film().bytes))[0].boxes.colr, undefined);
});

test("a stretched picture keeps its shape", async () => {
  const [v] = await shown(m.film({ tracks: [m.videoTrack({ video: [m.el("54b0", 853), m.el("54ba", 360)] }), m.audioTrack()] }).bytes);
  assert.deepEqual([v.boxes.pasp.readUInt32BE(0), v.boxes.pasp.readUInt32BE(4)], [853 * 360, 360 * 640]);
});

test("everything not handled is null", async () => {
  const block = m.simple(1, 0, m.frame());
  const one = (track, opts) => m.mkv([track], [m.cluster(0, block)], opts);
  assert.ok(await head(one(m.videoTrack())), "the plain one is fine");
  const cases = {
    "other video codec": one(m.videoTrack({ codec: "V_AV1" })),
    "content encodings": one(m.videoTrack({ extra: [m.el("6d80", m.el("6240", m.el("5031", 0)))] })),
    "Dolby Vision": one(m.videoTrack({ extra: [m.el("41e4", m.el("41e7", 0x64766343))] })),
    "size length over 8": one(m.videoTrack(), { head: m.ebml(m.el("42f3", 9)) }),
    "unknown-size cluster": m.mkv([m.videoTrack()], [m.unknownSize("1f43b675", m.el("e7", 0), block)]),
    "no codec data": one(m.videoTrack({ priv: Buffer.alloc(0) })),
    "no keyframe": m.mkv([m.videoTrack()], [m.cluster(0, m.simple(1, 0, m.frame(), false))]),
    "no picture": m.mkv([m.audioTrack()], [m.cluster(0, m.simple(2, 0, m.frame()))]),
    "no tracks": m.mkv([], [m.cluster(0, block)]),
    "no clusters": m.mkv([m.videoTrack()], []),
    "time out of range": m.mkv([m.videoTrack()], [m.cluster(2 ** 52, block)]),
  };
  for (const [name, bytes] of Object.entries(cases)) assert.equal(await head(bytes), null, name);
});

test("an unknown-size Segment is fine", async () => {
  const f = m.film();
  const h = m.ebml().length;
  const b = Buffer.from(f.bytes);
  Buffer.from("01ffffffffffffff", "hex").copy(b, h + 4);
  same((await shown(b))[0].samples, f.video, 0.01);
});

test("cut-short files are null at every length", async () => {
  const { bytes } = m.film({ n: 10 });
  for (let n = 0; n < bytes.length; n++) assert.equal(await head(bytes.subarray(0, n)), null, `${n} bytes`);
});

test("garbage never throws or hangs, and never points outside the file", async () => {
  assert.equal(await head(m.frame(100000)), null);
  assert.equal(await head(Buffer.alloc(100000)), null);
  const lace = m.laced(2, 0, [m.frame(300), m.frame(290), m.frame(310)], "ebml");
  const lace2 = m.laced(2, 64, [m.frame(300), m.frame(290), m.frame(310)], "xiph");
  const src = m.mkv([m.videoTrack(), m.audioTrack()], [m.cluster(0, m.group(1, 0, m.frame()), lace, lace2)]);
  let seed = 7;
  const rnd = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let k = 0; k < 3000; k++) {
    const b = Buffer.from(src);
    for (let j = 0; j <= k % 4; j++) b[rnd(b.length)] = [0, 0xff, 1, rnd(256)][rnd(4)];
    const h = await head(b);
    if (!h) continue;
    for (const t of m.readMp4(Buffer.concat([h, b])).tracks)
      for (const s of t.samples) assert.ok(s.data.length > 0 && s.data.byteOffset + s.data.length <= s.data.buffer.byteLength);
  }
});

test("a huge claimed size is refused without reading it", async () => {
  const claim = (id) => Buffer.concat([Buffer.from(id, "hex"), Buffer.from("011fffffffffffff", "hex")]);
  for (const id of ["1654ae6b", "1549a966", "1f43b675"])
    assert.equal(await head(Buffer.concat([m.ebml(), m.unknownSize("18538067"), claim(id), m.frame(5000)])), null, id);
});
