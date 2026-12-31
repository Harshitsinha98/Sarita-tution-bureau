import { cn } from "@/lib/utils";

/**
 * Soft moving colour fields behind glass panels. Radial gradients (not CSS blur filters) keep it
 * cheap on low-end Android phones; only `transform` is animated, and it stops for reduced motion.
 */
export function AuroraBackground({
  tone = "light",
  className,
}: {
  tone?: "light" | "dark";
  className?: string;
}) {
  const light = tone === "light";
  return (
    <div aria-hidden="true" className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}>
      <div
        className={cn(
          "absolute -top-1/3 -left-1/4 h-[85%] w-[80%] animate-aurora rounded-full motion-reduce:animate-none",
          light
            ? "bg-[radial-gradient(closest-side,rgb(110_92_250/0.38),transparent)]"
            : "bg-[radial-gradient(closest-side,rgb(110_92_250/0.55),transparent)]",
        )}
      />
      <div
        className={cn(
          "absolute top-[5%] -right-1/4 h-[75%] w-[70%] animate-aurora rounded-full [animation-delay:-6s] motion-reduce:animate-none",
          light
            ? "bg-[radial-gradient(closest-side,rgb(255_138_31/0.30),transparent)]"
            : "bg-[radial-gradient(closest-side,rgb(255_138_31/0.35),transparent)]",
        )}
      />
      <div
        className={cn(
          "absolute -bottom-1/3 left-1/4 h-[70%] w-[60%] animate-aurora rounded-full [animation-delay:-12s] motion-reduce:animate-none",
          light
            ? "bg-[radial-gradient(closest-side,rgb(236_72_153/0.18),transparent)]"
            : "bg-[radial-gradient(closest-side,rgb(56_189_248/0.28),transparent)]",
        )}
      />
      <div
        className={cn(
          "absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,#000_30%,transparent_75%)]",
          light
            ? "bg-[linear-gradient(to_right,rgb(58_42_163/0.07)_1px,transparent_1px),linear-gradient(to_bottom,rgb(58_42_163/0.07)_1px,transparent_1px)]"
            : "bg-[linear-gradient(to_right,rgb(255_255_255/0.06)_1px,transparent_1px),linear-gradient(to_bottom,rgb(255_255_255/0.06)_1px,transparent_1px)]",
          "bg-[size:44px_44px]",
        )}
      />
    </div>
  );
}
