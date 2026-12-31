"use client";

import { m, useInView } from "motion/react";
import { useRef } from "react";
import { cn } from "@/lib/utils";
import { useBelowFold } from "./useBelowFold";

/** Progress bar that grows to `value`% when it scrolls into view (full width in server HTML). */
export function AnimatedBar({
  value,
  className,
  delay = 0,
}: {
  value: number;
  className?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const below = useBelowFold(ref);
  const inView = useInView(ref, { once: true });
  const width = below && !inView ? "0%" : `${value}%`;
  return (
    <div ref={ref} className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-brand-100/70">
      <m.div
        className={cn("h-full rounded-full", className)}
        initial={false}
        animate={{ width }}
        transition={below && !inView ? { duration: 0 } : { duration: 1.1, delay, ease: [0.2, 0.7, 0.2, 1] }}
      />
    </div>
  );
}
