"use client";

import { m, type MotionStyle } from "motion/react";
import type { CSSProperties } from "react";

/** A light that runs along the card border. Adapted from Magic UI "border-beam" (MIT), see README.md. */
export function BorderBeam({
  size = 120,
  duration = 8,
  delay = 0,
  colorFrom = "#ff8a1f",
  colorTo = "#6e5cfa",
  borderWidth = 1.5,
}: {
  size?: number;
  duration?: number;
  delay?: number;
  colorFrom?: string;
  colorTo?: string;
  borderWidth?: number;
}) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 rounded-[inherit] border-(length:--border-beam-width) border-transparent mask-[linear-gradient(transparent,transparent),linear-gradient(#000,#000)] mask-intersect [mask-clip:padding-box,border-box]"
      style={{ "--border-beam-width": `${borderWidth}px` } as CSSProperties}
    >
      <m.div
        className="absolute aspect-square bg-linear-to-l from-(--color-from) via-(--color-to) to-transparent motion-reduce:hidden"
        style={
          {
            width: size,
            offsetPath: `rect(0 auto auto 0 round ${size}px)`,
            "--color-from": colorFrom,
            "--color-to": colorTo,
          } as MotionStyle
        }
        initial={{ offsetDistance: "0%" }}
        animate={{ offsetDistance: ["0%", "100%"] }}
        transition={{ repeat: Infinity, ease: "linear", duration, delay: -delay }}
      />
    </div>
  );
}
