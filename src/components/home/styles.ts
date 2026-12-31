import { cn } from "@/lib/utils";

/** Near-black pill button used across the homepage (the one strong call to action). */
export function inkButton(className?: string) {
  return cn(
    "group inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-ink px-6 font-semibold text-white",
    "shadow-[0_10px_30px_-10px_rgb(16_18_43/0.6),inset_0_1px_0_rgb(255_255_255/0.15)]",
    "transition-[transform,background-color,box-shadow] duration-200 hover:-translate-y-px hover:bg-[#1d2045] active:translate-y-0",
    className,
  );
}

/** Quiet glass pill button for secondary actions. */
export function glassButton(className?: string) {
  return cn(
    "glass inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-5 font-semibold text-ink",
    "transition-colors duration-200 hover:bg-white/80",
    className,
  );
}

/** Section label: a short marigold rule and small caps text (no icons, no gradients). */
export const eyebrow =
  "inline-flex items-center gap-2.5 text-[13px] font-semibold tracking-[0.14em] text-ink/60 uppercase";
