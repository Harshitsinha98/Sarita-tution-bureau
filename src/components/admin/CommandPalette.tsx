"use client";

import { ArrowRight, CornerDownLeft, Download, ExternalLink, Search, Sparkles } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { ADMIN_ICONS, type AdminNavGroup } from "./AdminChrome";

type Entry = { id: string; label: string; hint: string; icon: React.ReactNode; run: () => void };

/** Ctrl/⌘ K: jump to any admin page or run a quick action. Arrow keys + Enter, Esc closes. */
type PaletteProps = { onClose: () => void; groups: AdminNavGroup[]; onAskAi: (prompt?: string) => void };

export function CommandPalette({ open, ...props }: PaletteProps & { open: boolean }) {
  return <AnimatePresence>{open && <PaletteDialog {...props} />}</AnimatePresence>;
}

function PaletteDialog({ onClose, groups, onAskAi }: PaletteProps) {
  const t = useTranslations("admin.console");
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const entries = useMemo<{ section: string; items: Entry[] }[]>(() => {
    const pages: Entry[] = groups.flatMap((g) =>
      g.items.map((item) => {
        const Icon = ADMIN_ICONS[item.icon];
        return {
          id: item.href,
          label: item.label,
          hint: g.label,
          icon: <Icon className="size-4" aria-hidden="true" />,
          run: () => router.push(item.href),
        };
      }),
    );
    const actions: Entry[] = [
      {
        id: "ai",
        label: t("action.ai"),
        hint: "Ctrl J",
        icon: <Sparkles className="size-4 text-saffron-ink" aria-hidden="true" />,
        run: () => onAskAi(),
      },
      {
        id: "brief",
        label: t("action.brief"),
        hint: "AI",
        icon: <Sparkles className="size-4 text-saffron-ink" aria-hidden="true" />,
        run: () => onAskAi(t("ai.suggestions.brief")),
      },
      {
        id: "csv",
        label: t("action.payoutsCsv"),
        hint: "CSV",
        icon: <Download className="size-4" aria-hidden="true" />,
        run: () => window.open("/api/admin/payouts.csv", "_self"),
      },
      {
        id: "site",
        label: t("action.newTab"),
        hint: "↗",
        icon: <ExternalLink className="size-4" aria-hidden="true" />,
        run: () => window.open("/", "_blank", "noopener"),
      },
    ];
    const q = query.trim().toLowerCase();
    const match = (e: Entry) => !q || e.label.toLowerCase().includes(q) || e.hint.toLowerCase().includes(q);
    return [
      { section: t("actions"), items: actions.filter(match) },
      { section: t("pages"), items: pages.filter(match) },
    ].filter((s) => s.items.length > 0);
  }, [groups, query, router, t, onAskAi]);

  const flat = entries.flatMap((s) => s.items);

  useEffect(() => {
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, []);

  function run(entry: Entry | undefined) {
    if (!entry) return;
    onClose();
    entry.run();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") onClose();
    else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(flat.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      // Free text that matches nothing goes to Sarita AI as a question.
      if (!flat.length && query.trim()) {
        onClose();
        onAskAi(query.trim());
      } else run(flat[active]);
    }
  }

  let index = -1;
  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center px-3 pt-[12vh]"
      onKeyDown={onKeyDown}
    >
      <m.div
        className="absolute inset-0 bg-navy/25 backdrop-blur-[3px]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <m.div
        role="dialog"
        aria-modal="true"
        aria-label={t("search")}
        className="glass-strong relative w-full max-w-xl overflow-hidden rounded-[1.375rem]"
        initial={{ opacity: 0, y: -12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -8, scale: 0.98 }}
        transition={{ duration: 0.18, ease: "easeOut" }}
      >
        <div className="flex items-center gap-3 border-b border-navy/[0.08] px-4">
          <Search className="size-5 shrink-0 text-navy/40" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            placeholder={t("search")}
            aria-label={t("search")}
            className="h-14 flex-1 bg-transparent text-[16px] text-navy outline-none placeholder:text-navy/40"
          />
          <kbd className="rounded-md bg-navy/[0.06] px-1.5 py-0.5 font-sans text-[11px] font-semibold text-navy/50">
            Esc
          </kbd>
        </div>
        <div className="max-h-[55vh] overflow-y-auto p-2">
          {flat.length === 0 ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onAskAi(query.trim() || undefined);
              }}
              className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-3 text-left text-sm text-navy hover:bg-white"
            >
              <Sparkles className="size-4 text-saffron-ink" aria-hidden="true" />
              <span className="flex-1">
                {t("noResults")}
                {query.trim() && (
                  <span className="text-navy/55">
                    {" "}
                    · {t("action.ai")}: “{query.trim()}”
                  </span>
                )}
              </span>
              <ArrowRight className="size-4 text-navy/40" aria-hidden="true" />
            </button>
          ) : (
            entries.map((section) => (
              <div key={section.section} className="mb-1">
                <p className="px-3 pt-2 pb-1 text-[11px] font-semibold text-navy/40 uppercase [&:lang(en)]:tracking-[0.12em]">
                  {section.section}
                </p>
                {section.items.map((entry) => {
                  index += 1;
                  const i = index;
                  const selected = i === active;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onMouseEnter={() => setActive(i)}
                      onClick={() => run(entry)}
                      className={cn(
                        "flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] transition-colors",
                        selected
                          ? "bg-white text-navy shadow-[0_6px_16px_-12px_rgb(16_20_38/0.4)]"
                          : "text-navy/75",
                      )}
                    >
                      <span
                        className={cn(
                          "flex size-8 items-center justify-center rounded-lg",
                          selected ? "bg-navy text-white" : "bg-navy/[0.05] text-navy/60",
                        )}
                      >
                        {entry.icon}
                      </span>
                      <span className="flex-1 truncate font-medium">{entry.label}</span>
                      <span className="text-xs text-navy/40">{entry.hint}</span>
                      {selected && <CornerDownLeft className="size-3.5 text-navy/40" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>
        <div className="flex items-center gap-4 border-t border-navy/[0.07] px-4 py-2.5 text-[11px] text-navy/45">
          <span>↑ ↓</span>
          <span>Enter</span>
          <span className="ml-auto">{t("searchHint")}</span>
        </div>
      </m.div>
    </div>
  );
}
