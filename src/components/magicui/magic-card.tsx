"use client";

import { m, useMotionTemplate, useMotionValue } from "motion/react";
import type { PointerEvent, ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Glass card with a soft light that follows the mouse. Adapted from Magic UI "magic-card" (MIT,
 * gradient mode only), see README.md. On touch screens it is a plain glass card.
 */
export function MagicCard({
  children,
  className,
  gradientSize = 220,
  gradientColor = "rgb(110 92 250 / 0.16)",
}: {
  children: ReactNode;
  className?: string;
  gradientSize?: number;
  gradientColor?: string;
}) {
  const x = useMotionValue(-gradientSize);
  const y = useMotionValue(-gradientSize);
  const background = useMotionTemplate`radial-gradient(${gradientSize}px circle at ${x}px ${y}px, ${gradientColor}, transparent 100%)`;

  function move(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse") return;
    const rect = event.currentTarget.getBoundingClientRect();
    x.set(event.clientX - rect.left);
    y.set(event.clientY - rect.top);
  }

  function leave() {
    x.set(-gradientSize);
    y.set(-gradientSize);
  }

  return (
    <div
      onPointerMove={move}
      onPointerLeave={leave}
      className={cn("group glass relative isolate overflow-hidden", className)}
    >
      <m.div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 opacity-0 transition-opacity duration-300 group-hover:opacity-100 motion-reduce:hidden"
        style={{ background }}
      />
      {children}
    </div>
  );
}
