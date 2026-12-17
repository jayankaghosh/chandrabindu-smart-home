// OpenRouter usage the hub has caused: calls, tokens and dollars, kept as running
// totals plus per-day, per-feature and per-model buckets in data/llmUsage.json.
// Aggregates only (no per-call log), so the file stays small forever.

import fs from "fs";
import path from "path";

const FILE = path.join(process.cwd(), "data", "llmUsage.json");
/** Per-day buckets older than this are dropped; the totals keep everything. */
const KEEP_DAYS = 90;

export interface UsageBucket {
  calls: number;
  promptTokens: number;
  completionTokens: number;
  costUsd: number;
}

export interface UsageStore {
  /** When tracking started (first recorded call, or since the last reset). */
  since: string;
  totals: UsageBucket;
  byDay: Record<string, UsageBucket>;
  byFeature: Record<string, UsageBucket>;
  byModel: Record<string, UsageBucket>;
}

export interface UsageRecord {
  feature?: string;
  model: string;
  promptTokens?: number | null;
  completionTokens?: number | null;
  costUsd?: number | null;
}

const empty = (): UsageBucket => ({ calls: 0, promptTokens: 0, completionTokens: 0, costUsd: 0 });
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);

/** Hub-local calendar day, YYYY-MM-DD. */
function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function bump(b: UsageBucket | undefined, r: UsageRecord): UsageBucket {
  const out = b ?? empty();
  out.calls += 1;
  out.promptTokens += num(r.promptTokens);
  out.completionTokens += num(r.completionTokens);
  out.costUsd += num(r.costUsd);
  return out;
}

/** Add one call to a store (or a fresh one). Pure apart from mutating `store`. */
export function addUsage(store: UsageStore | null, r: UsageRecord, now = new Date()): UsageStore {
  const s: UsageStore = store ?? { since: now.toISOString(), totals: empty(), byDay: {}, byFeature: {}, byModel: {} };
  const day = dayKey(now);
  bump(s.totals, r);
  s.byDay[day] = bump(s.byDay[day], r);
  const feature = r.feature || "other";
  s.byFeature[feature] = bump(s.byFeature[feature], r);
  s.byModel[r.model] = bump(s.byModel[r.model], r);
  const oldest = dayKey(new Date(now.getTime() - KEEP_DAYS * 86_400_000));
  for (const k of Object.keys(s.byDay)) if (k < oldest) delete s.byDay[k];
  return s;
}

/** What the Settings card shows: totals, the last 7 days (oldest first) and the breakdowns. */
export function summarize(store: UsageStore | null, now = new Date()) {
  const s: Omit<UsageStore, "since"> & { since: string | null } = store ?? { since: null, totals: empty(), byDay: {}, byFeature: {}, byModel: {} };
  const last7Days = Array.from({ length: 7 }, (_, i) => {
    const day = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - i)));
    return { day, ...(s.byDay[day] ?? empty()) };
  });
  return { since: s.since, totals: s.totals, last7Days, byFeature: s.byFeature, byModel: s.byModel };
}

export function readLlmUsage(): UsageStore | null {
  try {
    const s = JSON.parse(fs.readFileSync(FILE, "utf8"));
    return s && s.totals && s.byDay ? (s as UsageStore) : null;
  } catch {
    return null;
  }
}

/** Record one OpenRouter call. Never throws: usage tracking must not break an AI feature. */
export function recordLlmUsage(r: UsageRecord): void {
  try {
    const next = addUsage(readLlmUsage(), r);
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    // Write-then-rename so a crash or a second process never leaves half a file.
    const tmp = `${FILE}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(next));
    fs.renameSync(tmp, FILE);
  } catch (err) {
    console.warn("[llmUsage] couldn't record usage:", (err as Error).message);
  }
}

export function resetLlmUsage(): void {
  fs.rmSync(FILE, { force: true });
}

/** The key's own numbers from OpenRouter (all apps using this key), in USD. */
export async function fetchOpenRouterKeyUsage(apiKey: string) {
  const res = await fetch("https://openrouter.ai/api/v1/key", {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`OpenRouter answered HTTP ${res.status}`);
  const d = (await res.json())?.data ?? {};
  const opt = (v: unknown) => (typeof v === "number" ? v : null);
  return {
    label: typeof d.label === "string" ? d.label : null,
    usage: opt(d.usage),
    usageDaily: opt(d.usage_daily),
    usageWeekly: opt(d.usage_weekly),
    usageMonthly: opt(d.usage_monthly),
    limit: opt(d.limit),
    limitRemaining: opt(d.limit_remaining),
    isFreeTier: d.is_free_tier === true,
  };
}
