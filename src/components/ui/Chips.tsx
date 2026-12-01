"use client";

import { cn } from "@/lib/utils";

export type Choice = { code: string; label: string };

/** Pill buttons for single or multiple choice. Large enough to tap on small phones. */
export function Chips({
  options,
  selected,
  onToggle,
  labelledBy,
  multiple,
}: {
  options: Choice[];
  selected: string[];
  onToggle: (code: string) => void;
  labelledBy: string;
  multiple: boolean;
}) {
  return (
    <div role={multiple ? "group" : "radiogroup"} aria-labelledby={labelledBy} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const on = selected.includes(option.code);
        return (
          <button
            key={option.code}
            type="button"
            role={multiple ? undefined : "radio"}
            aria-pressed={multiple ? on : undefined}
            aria-checked={multiple ? undefined : on}
            onClick={() => onToggle(option.code)}
            className={cn(
              "min-h-11 rounded-full px-4 text-[15px] font-semibold ring-1 transition-colors",
              on ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-ink ring-line hover:bg-brand-50",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
