// Shared LLM chat helper used by Insights and the Assistant. Talks to whichever
// provider Settings chose: OpenRouter (cloud) or a local model served by Ollama
// on the hub. Centralizes the call, transient-error retry and readable errors.

import { OpenRouter } from "@openrouter/sdk";
import type { LlmConfig } from "./config";
import { recordLlmUsage } from "./llmUsage";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LlmOptions {
  maxTokens?: number;
  temperature?: number;
  jsonObject?: boolean;
  /** Which feature made the call, for the OpenRouter usage report ("other" if unset). */
  feature?: string;
}

/** Send a chat to the configured LLM and return its text. Throws a readable Error. */
export async function callLlm(llm: LlmConfig, messages: ChatMessage[], opts: LlmOptions = {}): Promise<string> {
  return llm.provider === "local"
    ? callLocal(llm.baseUrl, llm.model, messages, opts)
    : callOpenRouter(llm.apiKey, llm.model, messages, opts);
}

/**
 * Send a chat completion to OpenRouter and return the text content.
 * Retries once on transient provider errors; throws a readable Error otherwise.
 */
export async function callOpenRouter(
  apiKey: string,
  model: string,
  messages: ChatMessage[],
  opts: LlmOptions = {},
): Promise<string> {
  const client = new OpenRouter({ apiKey });
  const chatRequest: any = {
    model,
    messages,
    stream: false,
    maxTokens: opts.maxTokens ?? 1200,
    temperature: opts.temperature ?? 0.3,
  };
  if (opts.jsonObject) chatRequest.responseFormat = { type: "json_object" };

  let result: any;
  for (let attempt = 0; ; attempt++) {
    try {
      result = await client.chat.send({ chatRequest } as any);
      break;
    } catch (err) {
      const e = err as any;
      const status: number | undefined = e?.statusCode;
      if (attempt < 1 && [429, 500, 502, 503].includes(status ?? 0)) {
        await new Promise((r) => setTimeout(r, 1800));
        continue;
      }
      let detail = e?.message || "request failed";
      if (typeof e?.body === "string" && e.body) {
        try {
          const parsed = JSON.parse(e.body);
          detail = parsed?.error?.message || e.body;
          const raw = parsed?.error?.metadata?.raw;
          if (raw) detail += ` (${typeof raw === "string" ? raw : JSON.stringify(raw)})`;
        } catch {
          detail = e.body;
        }
      }
      throw new Error(
        `OpenRouter${status ? ` (${status})` : ""}: ${detail}. The model may be overloaded — try again or pick another in Settings.`,
      );
    }
  }

  // OpenRouter returns token counts and the cost (USD) on every response.
  recordLlmUsage({
    feature: opts.feature,
    model: result?.model || model,
    promptTokens: result?.usage?.promptTokens,
    completionTokens: result?.usage?.completionTokens,
    costUsd: result?.usage?.cost,
  });

  let content = result?.choices?.[0]?.message?.content;
  if (Array.isArray(content)) {
    content = content.map((c: any) => c?.text ?? c?.content ?? "").join("");
  }
  return typeof content === "string" ? content.trim() : "";
}

/** Small local models are slow on a hub CPU: allow a long answer time. */
const LOCAL_TIMEOUT_MS = 180_000;
/** Context window for the local model. The Assistant's prompt carries the whole
 *  house (devices + live state), which is larger than Ollama's default. */
const LOCAL_NUM_CTX = 8192;

/** Qwen3 and other reasoning models may still emit a thinking block: drop it. */
function stripThinking(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

/** Chat with a model served by Ollama (native /api/chat, no streaming). */
export async function callLocal(baseUrl: string, model: string, messages: ChatMessage[], opts: LlmOptions = {}): Promise<string> {
  const url = `${baseUrl.replace(/\/+$/, "")}/api/chat`;
  const body: Record<string, unknown> = {
    model,
    messages,
    stream: false,
    think: false, // Qwen3: answer directly, no reasoning block
    options: { temperature: opts.temperature ?? 0.3, num_predict: opts.maxTokens ?? 1200, num_ctx: LOCAL_NUM_CTX },
  };
  if (opts.jsonObject) body.format = "json";

  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(LOCAL_TIMEOUT_MS),
      });
    } catch (err) {
      const e = err as Error;
      if (e.name === "TimeoutError") {
        throw new Error(`The local model (${model}) took longer than ${LOCAL_TIMEOUT_MS / 1000}s to answer. Try again, or switch to OpenRouter in Settings.`);
      }
      throw new Error(`Can't reach the local model server at ${baseUrl}. Is Ollama running on the hub? (Settings > AI features)`);
    }
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      const detail = typeof data?.error === "string" ? data.error : `HTTP ${res.status}`;
      // An older Ollama that doesn't know the `think` option: retry without it.
      if (attempt < 1 && /think/i.test(detail)) {
        delete body.think;
        continue;
      }
      if (res.status === 404 || /not found/i.test(detail)) {
        throw new Error(`The local model "${model}" isn't installed. On the hub, run: ollama pull ${model}`);
      }
      throw new Error(`Local model (${model}): ${detail}`);
    }
    const content = data?.message?.content;
    return typeof content === "string" ? stripThinking(content) : "";
  }
}

/** Is the local Ollama server up, and is the model pulled? (Settings status.) */
export async function localLlmStatus(baseUrl: string, model: string): Promise<{ reachable: boolean; installed: boolean; models: string[] }> {
  try {
    const res = await fetch(`${baseUrl.replace(/\/+$/, "")}/api/tags`, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return { reachable: false, installed: false, models: [] };
    const data: any = await res.json().catch(() => ({}));
    const models: string[] = Array.isArray(data?.models) ? data.models.map((m: any) => String(m?.name ?? m?.model ?? "")).filter(Boolean) : [];
    const want = model.includes(":") ? model : `${model}:latest`;
    return { reachable: true, installed: models.includes(want) || models.includes(model), models };
  } catch {
    return { reachable: false, installed: false, models: [] };
  }
}

/** Best-effort extraction of a JSON object from a model response. */
export function extractJson(raw: string): any | null {
  let s = raw.trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  if (!s.startsWith("{")) {
    const i = s.indexOf("{");
    const j = s.lastIndexOf("}");
    if (i >= 0 && j > i) s = s.slice(i, j + 1);
  }
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}
