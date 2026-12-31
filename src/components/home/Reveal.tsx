"use client";

import { m, useInView, useReducedMotion } from "motion/react";
import { type ReactNode, useRef } from "react";
import { useBelowFold } from "./useBelowFold";

/**
 * Fades and un-blurs content as it scrolls into view. Based on Magic UI "blur-fade" (MIT), rewritten
 * so the server HTML is visible without JavaScript: only content still below the screen after
 * hydration is hidden (instantly) and then revealed.
 */
export function Reveal({
  children,
  className,
  delay = 0,
  y = 24,
  as = "div",
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
  as?: "div" | "li" | "section";
}) {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const below = useBelowFold(ref);
  const inView = useInView(ref, { once: true, margin: "0px 0px -12% 0px" });
  const Component = m[as];
  const hidden = below && !inView && !reduce;
  return (
    <Component
      ref={ref as never}
      className={className}
      initial={false}
      animate={hidden ? { opacity: 0, y, filter: "blur(8px)" } : { opacity: 1, y: 0, filter: "blur(0px)" }}
      transition={hidden ? { duration: 0 } : { duration: 0.7, delay, ease: [0.2, 0.7, 0.2, 1] }}
    >
      {children}
    </Component>
  );
}
