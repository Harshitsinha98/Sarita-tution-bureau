import type { ReactNode } from "react";
import { eyebrow } from "./styles";

export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className={eyebrow}>
      <span aria-hidden="true" className="h-px w-6 bg-marigold-500" />
      {children}
    </p>
  );
}
