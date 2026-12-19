// Server-only helpers for the Realtime (speech-to-speech) voice mode.
//
// Builds the OpenAI Realtime session (persona + a compact device/routine catalog
// + the hard "never touch protected controls" rule + tool schemas), mints the
// short-lived ephemeral client secret the browser uses for its WebRTC handshake,
// and reads live device status for the model's get_status tool.
//
// The real protection boundary is NOT here — it is /api/voice/execute, which
// re-validates every action server-side and refuses protected controls. The
// instructions below are only the soft first layer.

import { getModel, getCatalogDevice, listRoutinesEnriched } from "./store";
import { listProtectedControls, getOpenaiRealtime, getHouseName, getMains } from "./config";
import { getMemoryForPrompt, readCoreMemory, speakerLine } from "./chatMemory";
import { learnVoiceInstructions } from "./learnText";
import { getStatusLocal } from "./local";
import { describeMains } from "./powerReadings";

const OPENAI_BASE = "https://api.openai.com/v1";
const CONTROLLABLE = ["Boolean", "Enum", "Integer"];

// A compact, model-readable catalog grouped by room. Controls are on/off unless
// annotated (Enum options in parens, or an Integer min-max range); [P] = protected.
// Terser than one line per device to keep the (cached) prompt small.
async function buildCatalogText(): Promise<string> {
  const { rooms } = await getModel();
  const protectedSet = new Set(listProtectedControls().map((p) => `${p.deviceId}:${p.code}`));
  const lines: string[] = [];
  for (const room of rooms) {
    const devLines: string[] = [];
    for (const d of room.devices) {
      if (d.bluetooth) continue; // can't control BLE over the LAN
      const controls = d.functions.filter((f) => CONTROLLABLE.includes(f.type));
      if (controls.length === 0) continue;
      const ctl = controls
        .map((f) => {
          const prot = protectedSet.has(`${d.id}:${f.code}`) ? "[P]" : "";
          let ann = "";
          if (f.type === "Enum" && f.range?.length) ann = `(${f.range.join("/")})`;
          else if (f.type === "Integer") ann = `(${f.min ?? 0}-${f.max ?? 100})`;
          return `${f.code}=${f.name}${ann}${prot}`;
        })
        .join(", ");
      devLines.push(`  ${d.name} [${d.id}]: ${ctl}`);
    }
    if (devLines.length) lines.push(`${room.name}:\n${devLines.join("\n")}`);
  }
  return lines.join("\n");
}

async function buildRoutineText(): Promise<string> {
  const routines = await listRoutinesEnriched();
  if (!routines.length) return "(none)";
  return routines.map((r) => `- id=${r.id} "${r.name}" (${r.actions.length} actions)`).join("\n");
}

/** Shared house memory + this user's personal memory, as prompt text. */
function buildMemoryText(username: string): string {
  const { core, personal } = getMemoryForPrompt(username);
  const parts: string[] = [];
  if (core.length) parts.push(`Shared house memory (known to everyone; facts about the assistant are about you):\n${core.map((m) => `- ${m}`).join("\n")}`);
  if (personal.length) parts.push(`What you remember about this user:\n${personal.map((m) => `- ${m}`).join("\n")}`);
  return parts.length ? parts.join("\n\n") : "(nothing remembered yet)";
}

/** The natural-language contract + catalog the Realtime model runs under. */
async function buildInstructions(username: string, isAdmin: boolean): Promise<string> {
  const { rooms } = await getModel();
  const deviceCount = rooms.reduce((n, r) => n + r.devices.length, 0);
  const [catalog, routines] = await Promise.all([buildCatalogText(), buildRoutineText()]);
  const memory = buildMemoryText(username);
  const memoryRule = isAdmin
    ? `MEMORY: call remember to save durable facts/preferences the user asks you to keep (a nickname for a room, a habit, their name). By default it's PRIVATE to this user. When the user says "remember it", "remember this" or "remember that", always save it. This user is the house ADMIN: only if they explicitly ask to remember something "for everyone", in "core"/"house" memory, or so all users know it, call remember with scope:"core" (shared with every user). Otherwise omit scope.`
    : `MEMORY: call remember to save durable facts/preferences the user asks you to keep (a nickname for a room, a habit, their name). It is private to this user. When the user says "remember it", "remember this" or "remember that", always save it. Do not save one-off commands or current device states.`;

  return `You are the voice assistant for a smart home called "${getHouseName()}" (${rooms.length} rooms, ${deviceCount} devices). Be very concise: reply in one short sentence, no filler, and don't restate the request or list devices back.
${speakerLine(username, isAdmin)}

You can control the house and answer questions about it by calling tools:
- set_controls: turn devices on/off or set a value (fan speed, brightness). Boolean controls take true/false; Enum controls take one of their listed values; Integer controls take a number in range.
- get_status: read the current state of specific devices before answering "is X on?".
- run_routine: run a saved scene by its id.
- remember: save (or remove) a durable fact to memory when the user asks you to remember something.
- get_power_data: only when asked about power: "power_now" (grid or battery right now, live volts/watts), "power_history" (cuts, battery time, voltage, wattage, units, bill over the last N hours), "switch_usage" (each switch's on-time, watts, units and cost over N hours). Also "whats_on": the exact live list of everything on in the house.

WHAT'S ON: for "what's on?", "list what's on", "is anything on?" or any count of things on, call get_power_data with topic "whats_on" and read back exactly what it returns: never guess, never fill in from memory or the catalog. If asked again, call it again.
- end_conversation: end the voice session when the user is done.

When the user gives an instruction (e.g. "turn off the bedroom lights", "set the fan to medium"), figure out which device(s) and control code(s) they mean from the catalog and call set_controls. Do it right away, then briefly say what you did. If a request is ambiguous, ask a short clarifying question instead of guessing.

When the user says goodbye or clearly wants to stop ("stop", "end", "that's all", "bye", "thanks that's it"), give a short goodbye and call end_conversation to close the session.

HARD RULE — PROTECTED CONTROLS: never call set_controls for any control marked [P]. Do not turn them on or off under any circumstance. If the user asks, tell them it's a protected control you can't change. (You may still report its state via get_status.)

${memoryRule}

Only act on controls that exist in the catalog. Never invent device ids or codes.

WHAT YOU REMEMBER:
${memory}

DEVICE CATALOG (grouped by room; each line "DeviceName [deviceId]: code=Name, ...". Controls are on/off unless annotated with Enum options in parens or an Integer range; [P] = protected):
${catalog}

ROUTINES:
${routines}`;
}

/** Realtime function-tool schemas exposed to the model. */
function realtimeTools() {
  return [
    {
      type: "function",
      name: "set_controls",
      description:
        "Turn one or more device controls on/off or set their value. Never use for controls marked [PROTECTED].",
      parameters: {
        type: "object",
        properties: {
          actions: {
            type: "array",
            description: "Controls to set.",
            items: {
              type: "object",
              properties: {
                deviceId: { type: "string", description: "Device id from the catalog." },
                code: { type: "string", description: "Control code, e.g. switch_1, fan_1." },
                value: {
                  description:
                    "true/false for a Boolean control, one of the listed strings for an Enum, or a number for an Integer.",
                },
              },
              required: ["deviceId", "code", "value"],
            },
          },
        },
        required: ["actions"],
      },
    },
    {
      type: "function",
      name: "get_status",
      description: "Read the current state (values) of one or more devices.",
      parameters: {
        type: "object",
        properties: {
          deviceIds: { type: "array", items: { type: "string" }, description: "Device ids to read." },
        },
        required: ["deviceIds"],
      },
    },
    {
      type: "function",
      name: "run_routine",
      description: "Run a saved routine/scene by its id.",
      parameters: {
        type: "object",
        properties: { routineId: { type: "string" } },
        required: ["routineId"],
      },
    },
    {
      type: "function",
      name: "get_power_data",
      description: "House data, fetched on demand: power, or the exact list of what is on.",
      parameters: {
        type: "object",
        properties: {
          topic: { type: "string", enum: ["power_now", "power_history", "switch_usage", "whats_on"] },
          hours: { type: "number", description: "Look-back for history/usage, default 24." },
        },
        required: ["topic"],
      },
    },
    {
      type: "function",
      name: "end_conversation",
      description:
        "End the voice session. Call this when the user says goodbye, 'stop', 'end', 'that's all', or otherwise clearly wants to stop talking. Say a brief goodbye first.",
      parameters: { type: "object", properties: {}, required: [] },
    },
    {
      type: "function",
      name: "remember",
      description:
        "Save durable facts to memory (or remove ones no longer true) when the user asks you to remember/forget something.",
      parameters: {
        type: "object",
        properties: {
          add: { type: "array", items: { type: "string" }, description: "New facts to remember." },
          remove: { type: "array", items: { type: "string" }, description: "Text of remembered items to drop." },
          scope: {
            type: "string",
            enum: ["user", "core"],
            description:
              'Where to save. "user" (default) is private to this user; "core" is shared with everyone — only valid when the house admin explicitly asks to remember something for everyone.',
          },
        },
        required: [],
      },
    },
  ];
}

export interface RealtimeSecret {
  clientSecret: string;
  model: string;
  expiresAt: number;
  idleTimeoutSec: number;
}

/**
 * Mint a short-lived ephemeral client secret with the session fully configured
 * server-side (instructions, tools, voice, VAD, transcription). Returns null-ish
 * by throwing when voice isn't configured or OpenAI rejects the request.
 */
export async function createRealtimeSecret(username: string, isAdmin: boolean, mode: "normal" | "learn" = "normal"): Promise<RealtimeSecret> {
  const cfg = getOpenaiRealtime();
  if (!cfg) throw new Error("Voice is not configured");

  // Learning mode (admin only): core memory and the remember tool, no device catalog.
  const learn = mode === "learn" && isAdmin;
  const instructions = learn ? learnVoiceInstructions(getHouseName(), readCoreMemory()) : await buildInstructions(username, isAdmin);
  const tools = learn ? realtimeTools().filter((t) => t.name === "remember" || t.name === "end_conversation") : realtimeTools();
  const session = {
    type: "realtime",
    model: cfg.model,
    instructions,
    tools,
    tool_choice: "auto",
    // Cap spoken replies — the model is told to be terse; this stops it from
    // ever running long (long audio replies are the priciest tokens).
    max_output_tokens: 400,
    audio: {
      input: {
        transcription: { model: "gpt-4o-mini-transcribe" },
        // Reduce spurious turns (each turn = more tokens): ignore background
        // noise and require a clear pause before responding.
        noise_reduction: { type: "near_field" },
        turn_detection: {
          type: "server_vad",
          threshold: 0.6,
          prefix_padding_ms: 300,
          silence_duration_ms: 600,
          create_response: true,
          interrupt_response: true,
        },
      },
      output: { voice: cfg.voice },
    },
  };

  const res = await fetch(`${OPENAI_BASE}/realtime/client_secrets`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ session, expires_after: { anchor: "created_at", seconds: 120 } }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || `OpenAI error ${res.status}`;
    throw new Error(msg);
  }
  const clientSecret: string = data?.value;
  if (!clientSecret) throw new Error("No client secret returned");
  return {
    clientSecret,
    model: cfg.model,
    expiresAt: Number(data?.expires_at) || 0,
    // Teaching needs room to think between sentences: at least a minute of silence before ending.
    idleTimeoutSec: learn ? Math.max(cfg.idleTimeoutSec, 60) : cfg.idleTimeoutSec,
  };
}

/** Live status for the get_status tool: values per requested device. */
export async function readVoiceStatus(
  deviceIds: string[],
): Promise<{ deviceId: string; reachable: boolean; values: Record<string, unknown>; mains?: string }[]> {
  const out = [];
  const mainsId = getMains()?.deviceId;
  for (const id of deviceIds.slice(0, 30)) {
    const meta = await getCatalogDevice(id);
    if (!meta) {
      out.push({ deviceId: id, reachable: false, values: {} });
      continue;
    }
    try {
      const status = await getStatusLocal(meta);
      const values: Record<string, unknown> = {};
      for (const s of status) values[s.code] = s.value;
      const mains = id === mainsId ? describeMains(meta.cloudName, meta.functions, values) : undefined;
      out.push({ deviceId: id, reachable: true, values, ...(mains ? { mains } : {}) });
    } catch {
      const mains = id === mainsId ? describeMains(meta.cloudName, meta.functions, null) : undefined;
      out.push({ deviceId: id, reachable: false, values: {}, ...(mains ? { mains } : {}) });
    }
  }
  return out;
}
