import { useId } from "react";

/** Brand mark: an open book under a marigold sun. Same artwork as /icons and app/icon.svg. */
export function LogoMark({ className }: { className?: string }) {
  const gradientId = useId();
  return (
    <svg viewBox="0 0 512 512" className={className} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6e5cfa" />
          <stop offset="1" stopColor="#3a2aa3" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="120" fill={`url(#${gradientId})`} />
      <circle cx="256" cy="150" r="46" fill="#ff8a1f" />
      <path d="M96 214c64-26 122-20 160 16v176c-38-34-96-40-160-16z" fill="#fff" />
      <path d="M416 214c-64-26-122-20-160 16v176c38-34 96-40 160-16z" fill="#fff" fillOpacity=".82" />
    </svg>
  );
}
