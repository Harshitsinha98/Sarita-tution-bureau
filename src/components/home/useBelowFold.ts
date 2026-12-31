"use client";

import { type RefObject, useEffect, useState } from "react";

/**
 * True once mounted if the element starts below the visible screen. Server HTML always shows
 * content; only content the visitor has not seen yet is hidden and then animated in.
 */
export function useBelowFold(ref: RefObject<Element | null>): boolean {
  const [below, setBelow] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (el && el.getBoundingClientRect().top > window.innerHeight) setBelow(true);
  }, [ref]);
  return below;
}
