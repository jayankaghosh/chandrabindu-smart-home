// Learning mode: the admin teaches the assistant facts that go straight into
// core (house) memory. Prompt and reply parsing only; no runtime imports, so
// node tests can load it.

type Msg = { role: "system" | "user" | "assistant"; content: string };

const LEARN_PROMPT = `You are in LEARNING MODE with the house admin. Everything they teach you goes into CORE MEMORY: the facts every user's assistant (chat and voice) knows about this house from now on.

Respond with ONLY a JSON object: {"reply": "short spoken-style answer", "add": ["fact to store"], "remove": ["exact text of a stored fact to delete"]}

- When they teach something, store it as one short, self-contained fact (who, what, where; no "the user said"). Write facts about you, the assistant, in the third person, e.g. "The assistant's name is Luna." Split several facts into several items. Don't store what is already there; to correct a fact, remove the old one and add the new one.
- When they ask what you know, answer from CORE MEMORY (summarise if it is long) with empty add/remove.
- When they ask you to forget something, put the matching stored text, copied exactly, in "remove". If nothing matches, say so.
- Names of people, pets, rooms and the assistant itself are welcome, as are habits, preferences and routines. Refuse only real secrets: passwords, PINs, door or alarm codes, Wi-Fi passwords, API keys, one-time codes, bank or card numbers.
- Only say you saved or forgot something when it is in "add" or "remove".
- Keep "reply" to one or two sentences. Output JSON only.`;

export function learnMessages(houseName: string, core: string[], history: Msg[]): Msg[] {
  const list = core.length ? core.map((c, i) => `${i + 1}. ${c}`).join("\n") : "(nothing yet)";
  return [
    { role: "system", content: `${LEARN_PROMPT}\n\nHouse: "${houseName}".\n\nCORE MEMORY:\n${list}` },
    ...history.filter((m) => m.role === "user" || m.role === "assistant").slice(-12),
  ];
}

const strings = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string" && !!s.trim()) : []);

export function readLearnReply(parsed: any): { reply: string; add: string[]; remove: string[] } {
  if (!parsed || typeof parsed !== "object") return { reply: "Sorry, I didn't catch that. Try again?", add: [], remove: [] };
  const reply = typeof parsed.reply === "string" && parsed.reply.trim() ? parsed.reply.trim() : "Done.";
  return { reply, add: strings(parsed.add), remove: strings(parsed.remove) };
}

/** The voice session's instructions in learning mode. */
export function learnVoiceInstructions(houseName: string, core: string[]): string {
  const list = core.length ? core.map((c, i) => `${i + 1}. ${c}`).join("\n") : "(nothing yet)";
  return `You are the voice assistant of the smart home "${houseName}", in LEARNING MODE with the house admin. Speak briefly: one or two short sentences.

Whatever they teach you, save it with the remember tool, always with scope "core": one short, self-contained fact per item. To correct a fact, remove the old text and add the new. When they ask what you know, answer from CORE MEMORY below. When they ask you to forget something, call remember with "remove" set to the stored text, copied exactly. Write facts about you in the third person, e.g. "The assistant's name is Luna." Names of people, pets, rooms and the assistant itself are welcome; refuse only real secrets (passwords, PINs, door or alarm codes, Wi-Fi passwords, API keys, one-time codes, bank or card numbers). You can't control devices in this mode. When they are done, say goodbye and call end_conversation.

CORE MEMORY:
${list}`;
}

/** What a learning turn really changed, from the core list before and after. */
export function memoryChanges(before: string[], after: string[]): { added: string[]; removed: string[] } {
  return { added: after.filter((x) => !before.includes(x)), removed: before.filter((x) => !after.includes(x)) };
}
