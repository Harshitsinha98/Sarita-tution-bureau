"use client";

import { m, useScroll, useSpring } from "motion/react";
import { useRef } from "react";

/** A line that fills as the visitor scrolls through the "how it works" steps. */
export function ScrollLine() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 85%", "end 45%"] });
  const scale = useSpring(scrollYProgress, { stiffness: 120, damping: 30 });
  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="absolute top-6 bottom-6 left-[1.6rem] w-0.5 rounded-full bg-brand-100 md:top-[1.55rem] md:right-[16.67%] md:bottom-auto md:left-[16.67%] md:h-0.5 md:w-auto"
    >
      <m.div
        className="h-full w-full origin-top rounded-full bg-linear-to-b from-brand-500 to-marigold-500 md:hidden"
        style={{ scaleY: scale }}
      />
      <m.div
        className="hidden h-full w-full origin-left rounded-full bg-linear-to-r from-brand-500 to-marigold-500 md:block"
        style={{ scaleX: scale }}
      />
    </div>
  );
}
