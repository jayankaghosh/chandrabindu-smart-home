// Short spoken samples of each Realtime voice for the Settings picker. The
// Realtime model itself speaks a fixed line once (the exact live voice), and
// the WAV is kept on disk, so replaying it costs nothing.
import fs from "node:fs";
import path from "node:path";

const REALTIME_URL = "wss://api.openai.com/v1/realtime";
const RATE = 24000; // Realtime's default output: 16-bit mono PCM at 24 kHz

type SocketLike = {
  onopen: (() => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  onerror: ((e: unknown) => void) | null;
  onclose: (() => void) | null;
  send(data: string): void;
  close(): void;
};
type SocketCtor = new (url: string, protocols: string[]) => SocketLike;

export function sampleLine(voice: string): string {
  const name = voice.charAt(0).toUpperCase() + voice.slice(1);
  return `Hi, I'm ${name}. The kitchen lights are off, and the bedroom fan is on low.`;
}

function wav(pcm: Buffer): Buffer {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); // PCM
  h.writeUInt16LE(1, 22); // mono
  h.writeUInt32LE(RATE, 24);
  h.writeUInt32LE(RATE * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

function speak(voice: string, apiKey: string, model: string, WS: SocketCtor, timeoutMs: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    // Server-side, so the key may ride in the subprotocol; it never reaches a browser.
    const ws = new WS(`${REALTIME_URL}?model=${encodeURIComponent(model)}`, [
      "realtime",
      `openai-insecure-api-key.${apiKey}`,
    ]);
    let settled = false;
    const finish = (err: Error | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      ws.close();
      if (err) reject(err);
      else if (!chunks.length) reject(new Error("OpenAI returned no audio"));
      else resolve(Buffer.concat(chunks));
    };
    const timer = setTimeout(() => finish(new Error("OpenAI took too long to answer")), timeoutMs);
    const send = (m: object) => ws.send(JSON.stringify(m));

    ws.onopen = () => {
      send({
        type: "session.update",
        session: {
          type: "realtime",
          output_modalities: ["audio"],
          instructions: "You are a voice sample. Read the user's sentence aloud exactly as written, warmly, and say nothing else.",
          audio: { output: { voice } },
        },
      });
      send({
        type: "conversation.item.create",
        item: { type: "message", role: "user", content: [{ type: "input_text", text: sampleLine(voice) }] },
      });
      send({ type: "response.create" });
    };
    ws.onmessage = (e) => {
      let m: any;
      try {
        m = JSON.parse(String(e.data));
      } catch {
        return;
      }
      if (m.type === "response.output_audio.delta" && typeof m.delta === "string") chunks.push(Buffer.from(m.delta, "base64"));
      else if (m.type === "response.done") finish(null);
      else if (m.type === "error") finish(new Error(m.error?.message || "OpenAI error"));
    };
    ws.onerror = () => finish(new Error("Couldn't connect to OpenAI"));
    ws.onclose = () => finish(new Error("OpenAI closed the connection"));
  });
}

export async function getVoiceSample(
  voice: string,
  apiKey: string,
  opts: { dir: string; model: string; WebSocketImpl?: SocketCtor; timeoutMs?: number },
): Promise<Buffer> {
  // The route checks the name against the voice list; this keeps it a safe file name.
  if (!/^[a-z]+$/.test(voice)) throw new Error("Unknown voice");
  const file = path.join(opts.dir, `${voice}.wav`);
  if (fs.existsSync(file)) return fs.readFileSync(file);

  const WS = opts.WebSocketImpl ?? (globalThis.WebSocket as unknown as SocketCtor);
  const audio = wav(await speak(voice, apiKey, opts.model, WS, opts.timeoutMs ?? 20000));
  fs.mkdirSync(opts.dir, { recursive: true });
  fs.writeFileSync(file, audio);
  return audio;
}
