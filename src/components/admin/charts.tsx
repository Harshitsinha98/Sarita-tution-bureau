import { cn } from "@/lib/utils";

/**
 * Small, dependency-free SVG charts for the admin dashboard (server components).
 * Each chart has a text label for screen readers; colours come from the brand tokens.
 */

export function Sparkline({
  values,
  className,
  tone = "saffron",
}: {
  values: number[];
  className?: string;
  tone?: "saffron" | "navy" | "emerald";
}) {
  const w = 120;
  const h = 36;
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? w / (values.length - 1) : w;
  const pts = values.map((v, i) => [i * step, h - 3 - (v / max) * (h - 8)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const area = `${line} L${w} ${h} L0 ${h} Z`;
  const color = { saffron: "#f26a21", navy: "#101426", emerald: "#059669" }[tone];
  const id = `spark-${tone}`;
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      className={cn("h-9 w-full overflow-visible", className)}
    >
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.22" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {values.length > 1 && (
        <>
          <path d={area} fill={`url(#${id})`} />
          <path
            d={line}
            fill="none"
            stroke={color}
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            pathLength={1}
            strokeDasharray="1"
            className="animate-draw"
          />
          <circle cx={pts.at(-1)![0]} cy={pts.at(-1)![1]} r="2.6" fill={color} />
        </>
      )}
    </svg>
  );
}

/** Vertical bars with value and label under each bar. */
export function Bars({
  data,
  label,
  format = (n) => String(n),
  highlightLast = true,
}: {
  data: { key: string; label: string; value: number }[];
  label: string;
  format?: (n: number) => string;
  highlightLast?: boolean;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div
      role="img"
      aria-label={`${label}: ${data.map((d) => `${d.label} ${format(d.value)}`).join(", ")}`}
      className="flex h-44 items-end gap-2.5"
    >
      {data.map((d, i) => {
        const last = highlightLast && i === data.length - 1;
        return (
          <div key={d.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
            <span
              className={cn("text-[11px] font-semibold tabular-nums", last ? "text-navy" : "text-navy/50")}
            >
              {format(d.value)}
            </span>
            <div className="flex w-full flex-1 items-end">
              <div
                className={cn(
                  "w-full origin-bottom animate-rise rounded-t-lg",
                  last
                    ? "bg-linear-to-t from-saffron-ink to-saffron shadow-[0_10px_20px_-12px_rgb(242_106_33/0.8)]"
                    : "bg-navy/[0.12]",
                )}
                style={{ height: `${Math.max(3, (d.value / max) * 100)}%`, animationDelay: `${i * 60}ms` }}
              />
            </div>
            <span className="truncate text-[11px] text-navy/45">{d.label}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Held (navy) and missed (saffron) classes per day, stacked. */
export function StackedDays({
  data,
  label,
  heldLabel,
  missedLabel,
}: {
  data: { date: string; held: number; missed: number }[];
  label: string;
  heldLabel: string;
  missedLabel: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.held + d.missed));
  return (
    <div>
      <div role="img" aria-label={label} className="flex h-36 items-end gap-1">
        {data.map((d, i) => (
          <div
            key={d.date}
            className="flex h-full min-w-0 flex-1 flex-col justify-end"
            title={`${d.date}: ${d.held} / ${d.missed}`}
          >
            <div
              className="flex animate-rise flex-col justify-end overflow-hidden rounded-md"
              style={{ height: `${((d.held + d.missed) / max) * 100}%`, animationDelay: `${i * 30}ms` }}
            >
              {d.missed > 0 && <div className="bg-saffron" style={{ flex: d.missed }} />}
              {d.held > 0 && <div className="bg-navy/80" style={{ flex: d.held }} />}
            </div>
            {d.held + d.missed === 0 && <div className="h-[3px] rounded-full bg-navy/10" />}
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-navy/45">
        <span>{data[0]?.date.slice(5)}</span>
        <span className="flex gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-sm bg-navy/80" />
            {heldLabel}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-sm bg-saffron" />
            {missedLabel}
          </span>
        </span>
        <span>{data.at(-1)?.date.slice(5)}</span>
      </div>
    </div>
  );
}

/** Ring showing a percentage (0-100). */
export function Ring({ pct, size = 44 }: { pct: number; size?: number }) {
  const r = 18;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, pct));
  return (
    <svg viewBox="0 0 44 44" width={size} height={size} aria-hidden="true" className="-rotate-90">
      <circle cx="22" cy="22" r={r} fill="none" stroke="rgb(16 20 38 / 0.08)" strokeWidth="4.5" />
      <circle
        cx="22"
        cy="22"
        r={r}
        fill="none"
        stroke={v >= 90 ? "#059669" : v >= 75 ? "#f26a21" : "#d92d20"}
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeDasharray={`${(v / 100) * c} ${c}`}
      />
    </svg>
  );
}
