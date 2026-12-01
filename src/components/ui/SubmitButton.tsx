"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { buttonClasses } from "./button-styles";

/** Form submit button that disables itself while the server action runs. */
export function SubmitButton({
  children,
  variant = "primary",
  size = "md",
  full = false,
  className,
  name,
  value,
  confirm,
}: {
  children: ReactNode;
  variant?: "primary" | "secondary" | "ghost";
  size?: "md" | "lg";
  full?: boolean;
  className?: string;
  name?: string;
  value?: string;
  /** If set, asks the user to confirm before submitting. */
  confirm?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={pending}
      aria-busy={pending}
      onClick={(event) => {
        if (confirm && !window.confirm(confirm)) event.preventDefault();
      }}
      className={buttonClasses({ variant, size, full, className })}
    >
      {children}
    </button>
  );
}
