"use client";

import { m, useInView } from "motion/react";
import { useRef } from "react";
import { cn } from "@/lib/utils";
import { useBelowFold } from "./useBelowFold";

/**
 * Bar that grows to `value`% when it scrolls into view (full width in server HTML).
 * `track={false}` renders only the bar, for a parent that draws its own track.
 */
export function AnimatedBar({
  value,
  className,
  delay = 0,
  track = true,
}: {
  value: number;
  className?: string;
  delay?: number;
  track?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const below = useBelowFold(ref);
  const inView = useInView(ref, { once: true });
  const waiting = below && !inView;
  const bar = (
    <m.div
      className={cn("h-full rounded-full", className)}
      initial={false}
      animate={{ width: waiting ? "0%" : `${value}%` }}
      transition={waiting ? { duration: 0 } : { duration: 1.1, delay, ease: [0.2, 0.7, 0.2, 1] }}
    />
  );
  return (
    <div
      ref={ref}
      className={track ? "mt-1.5 h-2 overflow-hidden rounded-full bg-ink/[0.06]" : "h-full w-full"}
    >
      {bar}
    </div>
  );
}
