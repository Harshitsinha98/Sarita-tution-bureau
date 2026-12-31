"use client";

import { useInView, useMotionValue, useReducedMotion, useSpring } from "motion/react";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * Counts up to `value` when scrolled into view. Adapted from Magic UI "number-ticker" (MIT), see
 * README.md: the server HTML shows the final value (correct without JavaScript and for
 * screen readers), and nothing moves with reduced motion.
 */
export function NumberTicker({
  value,
  startValue = 0,
  delay = 0,
  className,
  locale = "en-IN",
}: {
  value: number;
  startValue?: number;
  delay?: number;
  className?: string;
  locale?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion();
  const motionValue = useMotionValue(value);
  const spring = useSpring(motionValue, { damping: 60, stiffness: 100 });
  const inView = useInView(ref, { once: true });
  // Whole numbers count in whole steps; values like 82.5 keep their decimals.
  const decimals = Number.isInteger(value) ? 0 : 2;

  useEffect(() => {
    if (reduce) return;
    motionValue.jump(startValue);
    spring.jump(startValue);
  }, [reduce, motionValue, spring, startValue]);

  useEffect(() => {
    if (!inView || reduce) return;
    const timer = setTimeout(() => motionValue.set(value), delay * 1000);
    return () => clearTimeout(timer);
  }, [inView, reduce, motionValue, value, delay]);

  useEffect(() => {
    const formatter = new Intl.NumberFormat(locale, { maximumFractionDigits: decimals });
    return spring.on("change", (latest) => {
      if (ref.current) ref.current.textContent = formatter.format(latest);
    });
  }, [spring, locale, decimals]);

  return (
    <span ref={ref} className={cn("inline-block tabular-nums", className)}>
      {new Intl.NumberFormat(locale, { maximumFractionDigits: decimals }).format(value)}
    </span>
  );
}
