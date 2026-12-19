// OpenAI Realtime models and voices. No runtime imports, so node tests can load it.

export const REALTIME_MODELS = [
  { value: "gpt-realtime-2.1", label: "gpt-realtime-2.1 — best quality" },
  { value: "gpt-realtime-2.1-mini", label: "gpt-realtime-2.1-mini — faster & cheaper" },
];

export const REALTIME_VOICES = ["marin", "cedar", "alloy", "ash", "ballad", "coral", "echo", "sage", "shimmer", "verse"];

export function isRealtimeVoice(v: string): boolean {
  return REALTIME_VOICES.includes(v);
}
