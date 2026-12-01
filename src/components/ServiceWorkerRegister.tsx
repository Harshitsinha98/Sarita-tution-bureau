"use client";

import { useEffect } from "react";

/** Registers /sw.js in production builds (offline fallback page; offline queue arrives in M6). */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
      // Non-critical: the site works without the service worker.
    });
  }, []);
  return null;
}
