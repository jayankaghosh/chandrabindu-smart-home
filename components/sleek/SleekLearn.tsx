"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, Keyboard, Loader2, Mic, Send, Trash2, GraduationCap } from "lucide-react";
import SleekVoice from "./SleekVoice";

// Learning mode (admin only): teach the assistant by typing or talking. What it
// learns goes into core memory, which every user's chat and voice assistant
// knows in every session. The list shows it all, with a delete per item.

type Msg = { role: "user" | "assistant"; content: string; added?: string[]; removed?: string[] };

export default function SleekLearn() {
  const [items, setItems] = useState<string[] | null>(null);
  const [how, setHow] = useState<"type" | "talk">("type");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const reload = useCallback(() => {
    fetch("/api/ai/learn")
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => setItems(d.items ?? []))
      .catch(() => setItems([]));
  }, []);
  useEffect(reload, [reload]);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [msgs, busy]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const content = text.trim();
    if (!content || busy) return;
    // Only role and text go to the hub; the saved/forgotten notes are for the screen.
    const next: Msg[] = [...msgs, { role: "user", content }];
    setMsgs(next);
    setText("");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/learn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next.map(({ role, content }) => ({ role, content })) }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Couldn't reach the assistant");
      setMsgs([...next, { role: "assistant", content: d.reply, added: d.added ?? [], removed: d.removed ?? [] }]);
      if (Array.isArray(d.items)) setItems(d.items);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(item: string) {
    setConfirm(null);
    const res = await fetch("/api/ai/learn", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok && Array.isArray(d.items)) setItems(d.items);
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] lg:items-start">
      <section className="card flex flex-col p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white">
            <GraduationCap size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold text-slate-900 dark:text-slate-100">Teach the assistant</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              What you teach is remembered for everyone, in every chat and voice session.
            </p>
          </div>
          <div role="tablist" className="flex rounded-xl bg-white/50 p-1 dark:bg-white/[0.06]">
            {(
              [
                ["type", "Type", Keyboard],
                ["talk", "Talk", Mic],
              ] as const
            ).map(([k, label, Icon]) => (
              <button
                key={k}
                role="tab"
                aria-selected={how === k}
                onClick={() => setHow(k)}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  how === k
                    ? "bg-white text-slate-900 shadow-sm dark:bg-white/15 dark:text-white"
                    : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                <Icon size={14} />
                {label}
              </button>
            ))}
          </div>
        </div>

        {how === "talk" ? (
          <SleekVoice mode="learn" onMemoryChange={reload} />
        ) : (
          <>
            <div ref={scrollRef} className="mb-3 max-h-[50vh] min-h-[30vh] space-y-3 overflow-y-auto">
              {msgs.length === 0 && (
                <div className="flex min-h-[28vh] flex-col items-center justify-center gap-2 text-center text-sm text-slate-500 dark:text-slate-400">
                  <BookOpen size={24} className="opacity-60" />
                  <p className="max-w-sm">
                    Try “The Lilac room is the guest room”, “Mum wakes at 5:30, keep her room quiet”, “What do you know?” or
                    “Forget the guest room”.
                  </p>
                </div>
              )}
              {msgs.map((m, i) => (
                <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`max-w-[85%] whitespace-pre-wrap rounded-3xl px-4 py-2.5 text-[15px] leading-relaxed ${
                      m.role === "user" ? "bg-brand-500 text-white dark:bg-white dark:text-slate-900" : "bg-white/60 dark:bg-white/[0.08]"
                    }`}
                  >
                    {m.content}
                    {!!m.added?.length && (
                      <span className="mt-1.5 block text-xs font-medium text-emerald-600 dark:text-emerald-400">
                        Saved: {m.added.join(" · ")}
                      </span>
                    )}
                    {!!m.removed?.length && (
                      <span className="mt-1 block text-xs font-medium text-rose-500">Forgot: {m.removed.join(" · ")}</span>
                    )}
                    {m.role === "assistant" && m.added && !m.added.length && !m.removed?.length && (
                      <span className="mt-1.5 block text-xs text-slate-400">Nothing saved</span>
                    )}
                  </div>
                </div>
              ))}
              {busy && (
                <div className="flex justify-start">
                  <span className="rounded-3xl bg-white/60 px-4 py-2.5 dark:bg-white/[0.08]">
                    <Loader2 size={16} className="animate-spin text-slate-500" />
                  </span>
                </div>
              )}
            </div>
            {error && <p className="mb-2 text-sm text-rose-500">{error}</p>}
            <form onSubmit={send} className="flex items-center gap-2">
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Teach it something, or ask what it knows"
                aria-label="Message"
                className="field"
                maxLength={2000}
              />
              <button type="submit" disabled={busy || !text.trim()} className="btn-primary shrink-0" aria-label="Send">
                <Send size={15} />
              </button>
            </form>
          </>
        )}
      </section>

      <section className="card p-4 sm:p-5">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 className="font-semibold text-slate-900 dark:text-slate-100">What it knows</h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {items === null ? "…" : `${items.length} of 60`}
          </span>
        </div>
        {items === null ? (
          <Loader2 size={18} className="animate-spin text-slate-400" />
        ) : items.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">Nothing yet. Anything you teach shows up here.</p>
        ) : (
          <ul className="space-y-2">
            {items.map((it) => (
              <li
                key={it}
                className="flex items-start gap-2 rounded-xl border border-white/60 bg-white/40 px-3 py-2.5 text-sm text-slate-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200"
              >
                <span className="min-w-0 flex-1">{it}</span>
                {confirm === it ? (
                  <span className="flex shrink-0 gap-1">
                    <button onClick={() => remove(it)} className="rounded-lg bg-rose-500 px-2 py-1 text-xs font-medium text-white">
                      Forget
                    </button>
                    <button onClick={() => setConfirm(null)} className="rounded-lg px-2 py-1 text-xs text-slate-500">
                      Keep
                    </button>
                  </span>
                ) : (
                  <button
                    onClick={() => setConfirm(it)}
                    aria-label={`Forget: ${it}`}
                    className="shrink-0 rounded-lg p-1 text-slate-400 transition hover:bg-rose-500/10 hover:text-rose-500"
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
          Every chat and voice reply includes this list, so short facts keep the assistant quick and cheap.
        </p>
      </section>
    </div>
  );
}
