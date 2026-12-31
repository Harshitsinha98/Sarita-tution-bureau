"use client";

import { ArrowUp, Check, Copy, KeyRound, RotateCcw, ShieldCheck, Sparkles, X } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useTranslations } from "next-intl";
import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type Turn = { role: "user" | "assistant"; content: string; error?: boolean };

const SUGGESTIONS = ["brief", "risk", "growth", "plan", "feeMsg", "teacherMsg"] as const;

/** Very small formatter for AI answers: paragraphs, "- " / "1. " lists and **bold**. No HTML. */
function Rich({ text }: { text: string }) {
  const bold = (line: string): ReactNode[] =>
    line.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith("**") && part.endsWith("**") ? (
        <strong key={i} className="font-semibold text-navy">
          {part.slice(2, -2)}
        </strong>
      ) : (
        <Fragment key={i}>{part}</Fragment>
      ),
    );
  const blocks = text.split(/\n{2,}/);
  return (
    <div className="space-y-2.5">
      {blocks.map((block, bi) => {
        const lines = block.split("\n").filter((l) => l.trim());
        const isList = lines.length > 0 && lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l));
        if (isList) {
          return (
            <ul key={bi} className="space-y-1.5">
              {lines.map((l, li) => (
                <li key={li} className="flex gap-2">
                  <span aria-hidden="true" className="mt-[0.6em] size-1.5 shrink-0 rounded-full bg-saffron" />
                  <span>{bold(l.replace(/^\s*([-*•]|\d+[.)])\s+/, "").replace(/^#+\s*/, ""))}</span>
                </li>
              ))}
            </ul>
          );
        }
        return (
          <p key={bi} className="whitespace-pre-wrap">
            {bold(block.replace(/^#+\s*/gm, ""))}
          </p>
        );
      })}
    </div>
  );
}

/**
 * Sarita AI side panel. Sends the conversation to /api/admin/ai, which adds an anonymised
 * business snapshot and calls OpenAI. Works without a key too: it then explains how to connect.
 */
export function AiCopilot({
  open,
  prompt,
  nonce,
  configured,
  onClose,
}: {
  open: boolean;
  prompt?: string;
  nonce: number;
  configured: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("admin.console.ai");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const lastNonce = useRef(0);

  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    const history: Turn[] = [...turns.filter((x) => !x.error), { role: "user", content: q }];
    setTurns(history);
    setDraft("");
    setBusy(true);
    try {
      const res = await fetch("/api/admin/ai", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ messages: history.map(({ role, content }) => ({ role, content })) }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        text?: string;
        error?: string;
      } | null;
      if (res.ok && data?.ok && data.text)
        setTurns((h) => [...h, { role: "assistant", content: data.text! }]);
      else {
        const code = ["not_configured", "rate_limited", "bad_key", "provider_busy"].includes(
          data?.error ?? "",
        )
          ? data!.error!
          : "generic";
        setTurns((h) => [
          ...h,
          { role: "assistant", content: t(`errors.${code as "generic"}`), error: true },
        ]);
      }
    } catch {
      setTurns((h) => [...h, { role: "assistant", content: t("errors.generic"), error: true }]);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    if (prompt && nonce !== lastNonce.current && configured) {
      lastNonce.current = nonce;
      void ask(prompt);
    }
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, nonce]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [turns, busy]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <>
          <m.div
            className="fixed inset-0 z-[55] bg-navy/20 backdrop-blur-[2px] lg:bg-transparent lg:backdrop-blur-none"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <m.aside
            role="dialog"
            aria-label={t("title")}
            className="glass-strong fixed inset-y-2 right-2 z-[56] flex w-[calc(100%-1rem)] max-w-[27rem] flex-col overflow-hidden rounded-[1.5rem]"
            initial={{ x: "105%" }}
            animate={{ x: 0 }}
            exit={{ x: "105%" }}
            transition={{ type: "spring", stiffness: 340, damping: 36 }}
          >
            {/* Header */}
            <div className="relative overflow-hidden border-b border-navy/[0.07] px-5 pt-4 pb-4">
              <div
                aria-hidden="true"
                className="absolute -top-16 -right-10 size-48 rounded-full bg-[radial-gradient(closest-side,rgb(242_106_33/0.22),transparent)]"
              />
              <div className="relative flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-2xl bg-navy text-saffron shadow-[0_10px_20px_-10px_rgb(16_20_38/0.7)]">
                  <Sparkles className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-navy">{t("title")}</p>
                  <p className="text-xs text-navy/55">{t("subtitle")}</p>
                </div>
                {turns.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setTurns([])}
                    title={t("clear")}
                    aria-label={t("clear")}
                    className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-navy/55 hover:bg-white"
                  >
                    <RotateCcw className="size-4" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  title={t("close")}
                  aria-label={t("close")}
                  className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-navy/55 hover:bg-white"
                >
                  <X className="size-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Conversation */}
            <div ref={listRef} className="flex-1 space-y-4 overflow-y-auto px-5 py-5" aria-live="polite">
              {!configured && (
                <div className="rounded-2xl bg-white/80 p-4 ring-1 ring-saffron/30">
                  <p className="flex items-center gap-2 text-sm font-semibold text-navy">
                    <KeyRound className="size-4 text-saffron-ink" aria-hidden="true" />
                    {t("notConfigured")}
                  </p>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-navy/65">{t("notConfiguredBody")}</p>
                </div>
              )}
              {turns.length === 0 && (
                <div>
                  <p className="text-[13px] font-medium text-navy/55">{t("placeholder")}</p>
                  <div className="mt-3 grid gap-2">
                    {SUGGESTIONS.map((key, i) => (
                      <m.button
                        key={key}
                        type="button"
                        disabled={!configured}
                        onClick={() => void ask(t(`suggestions.${key}`))}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.05 * i }}
                        className="group cursor-pointer rounded-xl bg-white/70 px-3.5 py-2.5 text-left text-[13.5px] text-navy ring-1 ring-navy/[0.08] transition-[background-color,translate] hover:-translate-y-px hover:bg-white disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Sparkles
                          className="mr-2 inline size-3.5 align-[-2px] text-saffron-ink"
                          aria-hidden="true"
                        />
                        {t(`suggestions.${key}`)}
                      </m.button>
                    ))}
                  </div>
                </div>
              )}
              {turns.map((turn, i) =>
                turn.role === "user" ? (
                  <m.div
                    key={i}
                    className="flex justify-end"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                  >
                    <p className="max-w-[85%] rounded-2xl rounded-br-md bg-navy px-4 py-2.5 text-[14px] leading-relaxed whitespace-pre-wrap text-white">
                      {turn.content}
                    </p>
                  </m.div>
                ) : (
                  <m.div
                    key={i}
                    className="group"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                  >
                    <div
                      className={cn(
                        "rounded-2xl rounded-bl-md px-4 py-3 text-[14px] leading-relaxed text-navy/85",
                        turn.error
                          ? "bg-red-50 text-danger ring-1 ring-red-100"
                          : "bg-white/85 ring-1 ring-navy/[0.07]",
                      )}
                    >
                      <Rich text={turn.content} />
                    </div>
                    {!turn.error && (
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(turn.content);
                          setCopied(i);
                          setTimeout(() => setCopied((c) => (c === i ? null : c)), 1500);
                        }}
                        className="mt-1 inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-navy/45 hover:text-navy"
                      >
                        {copied === i ? (
                          <Check className="size-3" aria-hidden="true" />
                        ) : (
                          <Copy className="size-3" aria-hidden="true" />
                        )}
                        {copied === i ? t("copied") : t("copy")}
                      </button>
                    )}
                  </m.div>
                ),
              )}
              {busy && (
                <div className="flex items-center gap-2 text-[13px] text-navy/55">
                  <span className="flex gap-1" aria-hidden="true">
                    {[0, 1, 2].map((d) => (
                      <m.span
                        key={d}
                        className="size-1.5 rounded-full bg-saffron"
                        animate={{ opacity: [0.3, 1, 0.3], y: [0, -3, 0] }}
                        transition={{ duration: 0.9, repeat: Infinity, delay: d * 0.15 }}
                      />
                    ))}
                  </span>
                  {t("thinking")}
                </div>
              )}
            </div>

            {/* Composer */}
            <form
              className="border-t border-navy/[0.07] p-3"
              onSubmit={(e) => {
                e.preventDefault();
                void ask(draft);
              }}
            >
              <div className="flex items-end gap-2 rounded-2xl bg-white/80 p-1.5 ring-1 ring-navy/[0.09] focus-within:ring-2 focus-within:ring-navy">
                <textarea
                  ref={inputRef}
                  rows={1}
                  value={draft}
                  maxLength={2000}
                  disabled={!configured}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void ask(draft);
                    }
                  }}
                  placeholder={t("placeholder")}
                  aria-label={t("placeholder")}
                  className="max-h-36 min-h-10 flex-1 resize-none bg-transparent px-2.5 py-2 text-[14px] text-navy outline-none placeholder:text-navy/40 disabled:cursor-not-allowed"
                />
                <button
                  type="submit"
                  disabled={!configured || busy || !draft.trim()}
                  aria-label={t("send")}
                  className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-navy text-white transition-colors hover:bg-[#1b2140] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ArrowUp className="size-4" aria-hidden="true" />
                </button>
              </div>
              <p className="mt-2 flex items-center gap-1.5 px-1 text-[11px] text-navy/45">
                <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
                {t("privacy")}
              </p>
            </form>
          </m.aside>
        </>
      )}
    </AnimatePresence>
  );
}
