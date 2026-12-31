import type { ComponentProps, CSSProperties } from "react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/**
 * Call-to-action link with a light that travels around the edge.
 * Adapted from Magic UI "shimmer-button" (MIT), see README.md: a link instead of a button, and
 * brand colours. Pure CSS, so it animates before JavaScript loads.
 */
export function ShimmerLink({
  className,
  children,
  style,
  shimmerColor = "#ffd7a8",
  background = "linear-gradient(135deg, #6e5cfa 0%, #4934cc 55%, #2b1f78 100%)",
  ...props
}: ComponentProps<typeof Link> & { shimmerColor?: string; background?: string }) {
  return (
    <Link
      style={
        {
          "--spread": "90deg",
          "--shimmer-color": shimmerColor,
          "--radius": "1rem",
          "--speed": "3s",
          "--cut": "0.08em",
          "--bg": background,
          ...style,
        } as CSSProperties
      }
      className={cn(
        "group relative z-0 inline-flex min-h-14 items-center justify-center gap-2 overflow-hidden px-6 text-lg font-semibold whitespace-nowrap text-white",
        "[border-radius:var(--radius)] border border-white/15 [background:var(--bg)] shadow-[0_12px_40px_-10px_rgb(110_92_250/0.7)]",
        "transform-gpu transition-transform duration-300 ease-out hover:-translate-y-0.5 active:translate-y-px",
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className="@container-[size] absolute inset-0 -z-30 overflow-visible blur-[2px] motion-reduce:hidden"
      >
        <span className="absolute inset-0 aspect-square h-[100cqh] animate-shimmer-slide rounded-none [mask:none]">
          <span className="absolute -inset-full w-auto rotate-0 animate-spin-around [translate:0_0] [background:conic-gradient(from_calc(270deg-(var(--spread)*0.5)),transparent_0,var(--shimmer-color)_var(--spread),transparent_var(--spread))]" />
        </span>
      </span>
      {children}
      <span
        aria-hidden="true"
        className="absolute inset-0 size-full rounded-[inherit] shadow-[inset_0_-8px_10px_#ffffff1f] transition-shadow duration-300 group-hover:shadow-[inset_0_-6px_10px_#ffffff3f] group-active:shadow-[inset_0_-10px_10px_#ffffff3f]"
      />
      <span
        aria-hidden="true"
        className="absolute inset-(--cut) -z-20 [border-radius:var(--radius)] [background:var(--bg)]"
      />
    </Link>
  );
}
