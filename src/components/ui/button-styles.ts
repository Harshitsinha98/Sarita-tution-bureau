import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost";
type Size = "md" | "lg";

const base =
  "inline-flex items-center justify-center gap-2 rounded-2xl font-semibold transition-colors " +
  "disabled:cursor-not-allowed disabled:opacity-60 select-none";

const variants: Record<Variant, string> = {
  primary:
    "bg-brand-600 text-white shadow-lg shadow-brand-600/25 hover:bg-brand-700 active:bg-brand-800",
  secondary: "bg-white text-ink ring-1 ring-line hover:bg-brand-50 active:bg-brand-100",
  ghost: "text-brand-700 hover:bg-brand-50 active:bg-brand-100",
};

// Minimum 48px tall: comfortable tap targets on small Android phones.
const sizes: Record<Size, string> = {
  md: "min-h-12 px-5 text-base",
  lg: "min-h-14 px-6 text-lg",
};

export function buttonClasses(options: { variant?: Variant; size?: Size; full?: boolean; className?: string } = {}) {
  const { variant = "primary", size = "lg", full = false, className } = options;
  return cn(base, variants[variant], sizes[size], full && "w-full", className);
}
