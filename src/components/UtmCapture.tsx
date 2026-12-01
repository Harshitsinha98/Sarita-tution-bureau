"use client";

import { useEffect } from "react";

const KEY = "stb_utm";
const FIELDS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "ref"] as const;

/** Remembers the first ad/flyer parameters of this visit (first touch) for the request form. */
export function UtmCapture() {
  useEffect(() => {
    try {
      if (sessionStorage.getItem(KEY)) return;
      const params = new URLSearchParams(window.location.search);
      const utm: Record<string, string> = {};
      for (const field of FIELDS) {
        const value = params.get(field);
        if (value) utm[field] = value.slice(0, 100);
      }
      utm.landing_path = window.location.pathname.slice(0, 200);
      if (document.referrer) {
        try {
          const host = new URL(document.referrer).host;
          if (host && host !== window.location.host) utm.ref ??= host.slice(0, 100);
        } catch {
          // ignore malformed referrer
        }
      }
      sessionStorage.setItem(KEY, JSON.stringify(utm));
    } catch {
      // storage disabled: UTM is optional
    }
  }, []);
  return null;
}

export function readUtm(): Record<string, string> {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}
