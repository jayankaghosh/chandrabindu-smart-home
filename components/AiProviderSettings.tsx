"use client";

import { useCallback, useEffect, useState } from "react";
import { Cloud, Cpu, Loader2, CheckCircle2, RefreshCw, AlertTriangle } from "lucide-react";

export interface AiStatus {
  provider: "openrouter" | "local";
  hasKey: boolean;
  configured: boolean;
  enabled: boolean;
  available: boolean;
  model: string;
  openrouterModel: string;
  local: { baseUrl: string; model: string };
}

interface LocalCheck {
  baseUrl: string;
  model: string;
  reachable: boolean;
  installed: boolean;
  models: string[];
}

// Settings > AI features: which LLM the Assistant and Insights use. OpenRouter
// (cloud, needs a key; its form stays in Settings) or a local model served by
// Ollama on the hub, with a live check that the server is up and the model is
// pulled.
export default function AiProviderSettings({ ai, onChanged }: { ai: AiStatus; onChanged: (s: AiStatus) => void }) {
  const [baseUrl, setBaseUrl] = useState(ai.local.baseUrl);
  const [model, setModel] = useState(ai.local.model);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [check, setCheck] = useState<LocalCheck | null>(null);
  const [checking, setChecking] = useState(false);

  const runCheck = useCallback(async () => {
    setChecking(true);
    try {
      const res = await fetch("/api/insights/config/local");
      setCheck(res.ok ? await res.json() : null);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (ai.provider === "local") runCheck();
  }, [ai.provider, runCheck]);

  async function put(body: Record<string, unknown>) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/insights/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      onChanged(data);
      return true;
    } catch (e) {
      setMsg((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function saveLocal(e: React.FormEvent) {
    e.preventDefault();
    if (await put({ localBaseUrl: baseUrl, localModel: model })) {
      setMsg("Saved");
      runCheck();
    }
  }

  const choice = (p: AiStatus["provider"], label: string, sub: string, Icon: typeof Cloud) => {
    const active = ai.provider === p;
    return (
      <button
        type="button"
        onClick={() => !active && put({ provider: p })}
        disabled={busy}
        aria-pressed={active}
        className={`flex flex-1 items-start gap-2.5 rounded-xl border px-3.5 py-3 text-left transition-colors ${
          active
            ? "border-brand-500 bg-brand-500/10"
            : "border-white/60 bg-white/40 hover:bg-white/60 dark:border-white/10 dark:bg-white/[0.04]"
        }`}
      >
        <Icon size={18} className={active ? "mt-0.5 text-brand-500" : "mt-0.5 text-slate-400"} />
        <span>
          <span className="block text-sm font-medium text-slate-800 dark:text-slate-200">{label}</span>
          <span className="block text-xs text-slate-500 dark:text-slate-400">{sub}</span>
        </span>
      </button>
    );
  };

  return (
    <div className="mb-4 space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        {choice("openrouter", "OpenRouter", "Cloud models, needs an API key", Cloud)}
        {choice("local", "Local model", "Runs on the hub with Ollama, nothing leaves the house", Cpu)}
      </div>

      {ai.provider === "local" && (
        <>
          <form onSubmit={saveLocal} className="space-y-2">
            <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} className="field" placeholder="Ollama server (http://127.0.0.1:11434)" />
            <input value={model} onChange={(e) => setModel(e.target.value)} className="field" placeholder="Model (qwen3:1.7b)" />
            <div className="flex items-center gap-3">
              <button type="submit" disabled={busy || (baseUrl === ai.local.baseUrl && model === ai.local.model)} className="btn-primary disabled:opacity-50">
                {busy ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                Save
              </button>
              {msg && <span className="text-sm text-slate-600 dark:text-slate-300">{msg}</span>}
            </div>
          </form>

          <div className="flex items-start justify-between gap-3 rounded-xl border border-white/60 bg-white/40 px-3.5 py-3 text-sm dark:border-white/10 dark:bg-white/[0.04]">
            <div className="min-w-0 text-slate-600 dark:text-slate-300">
              {!check ? (
                <span className="text-slate-400">Checking the local model server…</span>
              ) : !check.reachable ? (
                <span className="flex items-start gap-2">
                  <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-500" />
                  <span>
                    Can&apos;t reach Ollama at {check.baseUrl}. Install it on the hub with{" "}
                    <code className="text-xs">scripts/install-local-llm.sh</code>, or check the address.
                  </span>
                </span>
              ) : !check.installed ? (
                <span className="flex items-start gap-2">
                  <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-500" />
                  <span>
                    Ollama is running, but {check.model} isn&apos;t installed. On the hub run{" "}
                    <code className="text-xs">ollama pull {check.model}</code>
                    {check.models.length > 0 && <> (installed: {check.models.join(", ")})</>}.
                  </span>
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  <CheckCircle2 size={15} className="text-emerald-500" /> Ready: {check.model} is installed and Ollama is running.
                </span>
              )}
            </div>
            <button type="button" onClick={runCheck} disabled={checking} aria-label="Check again" className="shrink-0 text-slate-400 hover:text-slate-600">
              <RefreshCw size={15} className={checking ? "animate-spin" : ""} />
            </button>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            A small local model is private and free, but slower and less sharp than the cloud ones: expect a few seconds
            to a minute per answer on the hub.
          </p>
        </>
      )}
      {ai.provider !== "local" && msg && <p className="text-sm text-slate-600 dark:text-slate-300">{msg}</p>}
    </div>
  );
}
