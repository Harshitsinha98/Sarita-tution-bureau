import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Shared, server-safe building blocks. Tap targets stay at least 44-48px tall. */

export const inputClass =
  "min-h-12 w-full rounded-2xl bg-white px-4 text-base ring-1 ring-line outline-none focus:ring-2 focus:ring-brand-500 disabled:bg-canvas";

export function Card({ className, children, ...rest }: ComponentProps<"div">) {
  return (
    <div data-surface="card" className={cn("rounded-[var(--radius-card)] bg-white p-4 ring-1 ring-line md:p-5", className)} {...rest}>
      {children}
    </div>
  );
}

export function PageTitle({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 data-surface="title" className="text-2xl font-bold">{title}</h1>
        {subtitle && <p className="mt-1 text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function SectionTitle({ children, className }: { children: ReactNode; className?: string }) {
  return <h2 className={cn("mb-3 text-lg font-bold", className)}>{children}</h2>;
}

const tones = {
  neutral: "bg-canvas text-muted ring-line",
  brand: "bg-brand-50 text-brand-700 ring-brand-100",
  success: "bg-green-50 text-green-700 ring-green-100",
  warning: "bg-marigold-50 text-marigold-600 ring-marigold-100",
  danger: "bg-red-50 text-danger ring-red-100",
} as const;
export type Tone = keyof typeof tones;

export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ring-1",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string | null;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-semibold">
        {label}
      </label>
      {children}
      {hint && !error && <p className="text-sm text-muted">{hint}</p>}
      {error && (
        <p className="text-sm font-medium text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: string; tone?: Tone }) {
  return (
    <Card className="p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className={cn("mt-1 text-2xl font-extrabold", tone === "danger" && "text-danger", tone === "success" && "text-success")}>
        {value}
      </p>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </Card>
  );
}

export function Alert({ tone = "brand", children }: { tone?: "brand" | "danger" | "success" | "warning"; children: ReactNode }) {
  const map = {
    brand: "bg-brand-50 text-brand-800",
    danger: "bg-red-50 text-danger",
    success: "bg-green-50 text-green-800",
    warning: "bg-marigold-50 text-marigold-600",
  };
  return <p className={cn("rounded-xl px-3 py-2 text-sm font-medium", map[tone])}>{children}</p>;
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl border border-dashed border-line p-6 text-center text-muted">{children}</p>;
}

/** Row of label/value pairs for detail screens. */
export function KeyValues({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[max-content_1fr]">
      {items.map((item) => (
        <div key={item.label} className="contents">
          <dt className="text-sm text-muted">{item.label}</dt>
          <dd className="font-medium break-words">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
