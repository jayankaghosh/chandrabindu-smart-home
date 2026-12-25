"use client";

// What must be agreed to before a film starts, one question after another. The hub says what to ask (data/confirmations.json).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { askUrl, CONFIRM, pending, type Block, type Confirmation } from "@tv/drive/confirm";
import { call } from "../drive/driveApi";
import { moveFocus, type Way } from "./keys";
import { Button, cx } from "./parts";
import s from "./theatre.module.css";

const Message = ({ blocks }: { blocks: Block[] }) => (
  <div className={s.confirmText}>
    {blocks.map((b, i) =>
      b.type === "image" ? (
        <img key={i} src={b.src} alt={b.alt} style={{ width: `calc(var(--u) * ${b.width})`, marginInline: b.align === "center" ? "auto" : undefined }} />
      ) : (
        <p key={i} className={cx(b.size === "large" && s.confirmLarge, b.size === "small" && s.confirmSmall)} style={{ textAlign: b.align }}>
          {b.bullet && `${b.bullet} `}
          {b.runs.map((r, j) => <span key={j} style={{ fontWeight: r.bold ? 700 : undefined, fontStyle: r.italic ? "italic" : undefined, textDecoration: r.underline ? "underline" : undefined, color: r.color }}>{r.text}</span>)}
        </p>
      ),
    )}
  </div>
);

/** `children` only once everything the hub asks about this video is agreed to. */
export function Gate({ path, onLeave, children }: { path: string; onLeave: () => void; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const [asks, setAsks] = useState<Confirmation[] | null>(null);
  const [trouble, setTrouble] = useState<"check" | "save" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const busy = useRef(false);
  useEffect(() => {
    let live = true;
    setTrouble(null);
    pending(() => call(askUrl(path), { cache: "no-store" })).then((a) => live && setAsks(a), () => live && setTrouble("check"));
    return () => { live = false; };
  }, [path, attempt]);
  const ask = asks?.[0];
  const open = asks?.length === 0;
  // Each question starts on its first button.
  useEffect(() => { if (!open) (root.current?.querySelector<HTMLElement>("button") ?? root.current)?.focus({ preventScroll: true }); }, [ask, open, trouble]);
  if (open) return <>{children}</>;

  const accept = async () => {
    if (busy.current || !ask) return;
    busy.current = true;
    try {
      await call(CONFIRM, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path, id: ask.id }) });
      setTrouble(null);
      setAsks((a) => a!.slice(1));
    } catch {
      setTrouble("save");
    } finally {
      busy.current = false;
    }
  };
  const keys = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape" || e.key === "Backspace") {
      e.preventDefault();
      if (!e.repeat) onLeave();
    } else if (e.key.startsWith("Arrow") && moveFocus(root.current!, e.key as Way)) e.preventDefault();
    else if (e.key === "Enter" && e.repeat) e.preventDefault();
  };
  return (
    <div ref={root} tabIndex={-1} className={cx(s.ask, s.solid)} data-dialog role="alertdialog" aria-label={ask?.title ?? "Before it starts"} onKeyDown={keys}>
      {ask ? (
        <>
          <h2>{ask.title}</h2>
          <Message key={ask.id} blocks={ask.blocks} />
          {trouble && <p role="alert">That couldn&apos;t be saved. Try again.</p>}
          <div className={s.askButtons}>
            <Button onClick={accept}>{ask.accept}</Button>
            <Button onClick={onLeave}>{ask.deny}</Button>
          </div>
        </>
      ) : trouble ? (
        <>
          <h2>This couldn&apos;t be opened</h2>
          <p>The hub didn&apos;t say whether there is something to agree to first.</p>
          <div className={s.askButtons}>
            <Button onClick={() => setAttempt((n) => n + 1)}>Try again</Button>
            <Button onClick={onLeave}>Close</Button>
          </div>
        </>
      ) : (
        <Loader2 className="animate-spin" aria-label="Loading" />
      )}
    </div>
  );
}
