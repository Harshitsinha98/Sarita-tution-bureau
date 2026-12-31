"use client";

import { ArrowRight, Menu, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Link } from "@/i18n/navigation";

/** Phone menu for the homepage header: section links, login and the main call to action. */
export function MobileNav({
  links,
  loginLabel,
  ctaLabel,
  openLabel,
  closeLabel,
}: {
  links: { href: string; label: string }[];
  loginLabel: string;
  ctaLabel: string;
  openLabel: string;
  closeLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={open ? closeLabel : openLabel}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex size-11 cursor-pointer items-center justify-center rounded-[10px] text-navy ring-1 ring-navy/10 transition-colors hover:bg-white lg:hidden"
      >
        {open ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
      </button>
      {open && (
        <div
          id={panelId}
          className="fixed inset-x-0 top-16 z-40 animate-rise border-b border-navy/[0.08] bg-paper px-5 pt-2 pb-5 shadow-[0_24px_40px_-24px_rgb(16_20_38/0.35)] [animation-duration:0.25s] lg:hidden"
        >
          <nav className="flex flex-col">
            {links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="flex min-h-12 items-center border-b border-navy/[0.06] text-[17px] font-medium text-navy"
              >
                {link.label}
              </a>
            ))}
          </nav>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Link
              href="/login"
              className="inline-flex min-h-12 items-center justify-center rounded-xl font-semibold text-navy ring-1 ring-navy/15"
            >
              {loginLabel}
            </Link>
            <Link
              href="/request"
              className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl bg-navy font-semibold text-white"
            >
              {ctaLabel}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}
    </>
  );
}
