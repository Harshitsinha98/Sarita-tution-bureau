"use client";

import { LazyMotion, MotionConfig } from "motion/react";
import type { ReactNode } from "react";

const loadFeatures = () => import("./motion-features").then((mod) => mod.default);

/**
 * Motion (framer-motion) setup for the homepage:
 * - LazyMotion + `m` components: the animation engine downloads after the page is usable.
 * - reducedMotion="user": people who turn animations off in their phone settings get none.
 */
export function HomeMotion({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={loadFeatures} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
