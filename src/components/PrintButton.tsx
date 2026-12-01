"use client";

import { Printer } from "lucide-react";
import { buttonClasses } from "@/components/ui/button-styles";

/** Opens the browser print dialog (also "Save as PDF" on phones). */
export function PrintButton({ label }: { label: string }) {
  return (
    <button type="button" onClick={() => window.print()} className={buttonClasses({ variant: "secondary", size: "md", full: true, className: "print:hidden" })}>
      <Printer className="size-4" aria-hidden="true" />
      {label}
    </button>
  );
}
