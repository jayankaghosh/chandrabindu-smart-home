"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, RotateCcw } from "lucide-react";
import { dayTimeText } from "./clock";

interface Bucket {
  calls: number;
  promptTokens: number;
  completionTokens: number;
  costUsd: number;
}

interface UsageResponse {
  app: {
    since: string | null;
    totals: Bucket;
    last7Days: (Bucket & { day: string })[];
    byFeature: Record<string, Bucket>;
    byModel: Record<string, Bucket>;
  };
  account: {
    label: string | null;
    usage: number | null;
    usageDaily: number | null;
    usageWeekly: number | null;
    usageMonthly: number | null;
    limit: number | null;
    limitRemaining: number | null;
    isFreeTier: boolean;
  } | null;
  accountError?: string;
}

const FEATURE_LABELS: Record<string, string> = { chat: "Assistant chat", insights: "Insights", learn: "Learning mode", drive: "Film suggestions", other: "Other" };

function usd(v: number | null | undefined): string {
  if (v == null) return "–";
  return `$${v.toFixed(v > 0 && v < 0.01 ? 4 : 2)}`;
}
const tokens = (n: number) => n.toLocaleString();

// Settings card: what the AI features have cost through OpenRouter. The hub's own
// tracked numbers (since tracking started) plus the key's totals from OpenRouter.
export default function AiUsageSettings() {
  const [data, setData] = useState<UsageResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/usage", { cache: "no-store" });
      if (!res.ok) throw new Error();
      setData(await res.json());
    } catch {
      setError("Couldn't load usage.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function reset() {
    if (!confirm("Reset this hub's usage counters to zero? OpenRouter's own account totals are not affected.")) return;
    setBusy(true);
    const res = await fetch("/api/ai/usage", { method: "DELETE" }).catch(() => null);
    if (!res?.ok) setError("Couldn't reset.");
    await load();
  }

  if (!data) {
    return error ? <p className="text-sm text-red-500">{error}</p> : <Loader2 size={16} className="animate-spin text-slate-400" />;
  }

  const { app, account, accountError } = data;
  const t = app.totals;
  const maxDay = Math.max(...app.last7Days.map((d) => d.costUsd), 0);
  const maxCalls = Math.max(...app.last7Days.map((d) => d.calls), 0);

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500 dark:text-slate-400">
        Every OpenRouter call this hub makes (Insights, the Assistant and the Telegram bot through it). Local models and
        Voice aren&apos;t OpenRouter, so they aren&apos;t counted.
      </p>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Spent" value={usd(t.costUsd)} />
        <Stat label="Calls" value={tokens(t.calls)} />
        <Stat label="Prompt tokens" value={tokens(t.promptTokens)} />
        <Stat label="Completion tokens" value={tokens(t.completionTokens)} />
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        {app.since ? `Tracked since ${dayTimeText(app.since, true)}` : "No OpenRouter calls tracked yet."}
      </p>

      <div>
        <h3 className="mb-2 text-sm font-medium text-slate-700 dark:text-slate-300">Last 7 days</h3>
        <ul className="space-y-1.5">
          {app.last7Days.map((d) => {
            // Paid usage scales by dollars; free models (cost 0) fall back to calls.
            const share = maxDay > 0 ? d.costUsd / maxDay : maxCalls > 0 ? d.calls / maxCalls : 0;
            return (
              <li key={d.day} className="flex items-center gap-3 text-sm">
                <span className="w-24 shrink-0 text-slate-500 dark:text-slate-400">
                  {new Date(`${d.day}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}
                </span>
                <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-black/[0.05] dark:bg-white/[0.08]">
                  <div className="h-full rounded-full bg-brand-500 dark:bg-slate-200" style={{ width: `${share * 100}%` }} />
                </div>
                <span className="w-32 shrink-0 text-right tabular-nums text-slate-700 dark:text-slate-300">
                  {usd(d.costUsd)} · {d.calls} call{d.calls === 1 ? "" : "s"}
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      <Breakdown title="By feature" rows={app.byFeature} label={(k) => FEATURE_LABELS[k] ?? k} />
      <Breakdown title="By model" rows={app.byModel} label={(k) => k} />

      <div className="rounded-xl border border-white/60 bg-white/40 px-3.5 py-3 dark:border-white/10 dark:bg-white/[0.05]">
        <h3 className="text-sm font-medium text-slate-800 dark:text-slate-200">OpenRouter account (all apps using this key)</h3>
        {account ? (
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
            <Pair label="All time" value={usd(account.usage)} />
            <Pair label="Today" value={usd(account.usageDaily)} />
            <Pair label="This week" value={usd(account.usageWeekly)} />
            <Pair label="This month" value={usd(account.usageMonthly)} />
            {account.limit != null && <Pair label="Limit" value={usd(account.limit)} />}
            {account.limitRemaining != null && <Pair label="Remaining" value={usd(account.limitRemaining)} />}
            {account.isFreeTier && <Pair label="Tier" value="Free" />}
          </dl>
        ) : (
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{accountError ?? "Couldn't reach OpenRouter."}</p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button onClick={load} disabled={busy} className="btn-ghost">
          {busy ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
          Refresh
        </button>
        <button onClick={reset} disabled={busy || !app.since} className="btn-ghost text-red-500">
          <RotateCcw size={15} />
          Reset counters
        </button>
        {error && <p className="text-sm text-red-500">{error}</p>}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/60 bg-white/40 px-3 py-2.5 dark:border-white/10 dark:bg-white/[0.05]">
      <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
      <p className="text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">{value}</p>
    </div>
  );
}

function Pair({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="tabular-nums text-slate-800 dark:text-slate-200">{value}</dd>
    </div>
  );
}

function Breakdown({ title, rows, label }: { title: string; rows: Record<string, Bucket>; label: (k: string) => string }) {
  const entries = Object.entries(rows).sort((a, b) => b[1].costUsd - a[1].costUsd || b[1].calls - a[1].calls);
  if (!entries.length) return null;
  return (
    <div>
      <h3 className="mb-2 text-sm font-medium text-slate-700 dark:text-slate-300">{title}</h3>
      <ul className="divide-y divide-black/5 text-sm dark:divide-white/10">
        {entries.map(([k, b]) => (
          <li key={k} className="flex items-center justify-between gap-3 py-1.5">
            <span className="min-w-0 truncate text-slate-700 dark:text-slate-300">{label(k)}</span>
            <span className="shrink-0 tabular-nums text-slate-500 dark:text-slate-400">
              {b.calls} call{b.calls === 1 ? "" : "s"} · {tokens(b.promptTokens + b.completionTokens)} tokens · {usd(b.costUsd)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
