import { BookOpen, ChartNoAxesCombined, Check, MessageCircle, PencilLine } from "lucide-react";
import { useTranslations } from "next-intl";
import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

/** Staggered CSS entrance: runs before JavaScript, and is instant with reduced motion. */
const delay = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` });

/**
 * A sample of the parent app in a glass phone, with the WhatsApp updates a parent gets.
 * Static sample content (labelled), animated with CSS only so the hero paints fast.
 */
export function PhoneDemo() {
  const t = useTranslations("home.phone");
  const timeline = [
    { icon: Check, text: t("arrived"), tone: "bg-emerald-500 text-white" },
    { icon: BookOpen, text: t("topic"), tone: "bg-ink text-white" },
    { icon: PencilLine, text: t("homework"), tone: "bg-marigold-500 text-white" },
  ];
  return (
    <figure aria-label={t("label")} className="relative mx-auto w-full max-w-[22rem]">
      {/* Phone */}
      <div className="glass-strong relative animate-rise rounded-[2.75rem] p-2.5" style={delay(150)}>
        <div className="overflow-hidden rounded-[2.2rem] bg-ivory/85 ring-1 ring-ink/5">
          <div className="flex items-center justify-between px-6 pt-3 text-[11px] font-semibold text-ink/70">
            <span>5:05</span>
            <span aria-hidden="true" className="h-5 w-20 rounded-full bg-ink/90" />
            <span className="tabular-nums">4G</span>
          </div>
          <div className="px-5 pt-5 pb-6">
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="flex size-10 items-center justify-center rounded-full bg-linear-to-br from-dusk-peach to-dusk-rose text-sm font-bold text-ink"
              >
                आ
              </span>
              <p className="text-[15px] font-semibold">{t("greeting")}</p>
            </div>

            <div className="mt-5 rounded-3xl bg-white p-4 shadow-[0_12px_30px_-18px_rgb(16_18_43/0.35)] ring-1 ring-ink/5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold tracking-wide text-muted uppercase">{t("today")}</p>
                <span className="relative flex size-2.5" aria-hidden="true">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400/70 motion-reduce:hidden" />
                  <span className="relative inline-flex size-2.5 rounded-full bg-emerald-500" />
                </span>
              </div>
              <p className="mt-1 font-bold">{t("slot")}</p>
              <ol className="mt-4 space-y-3">
                {timeline.map(({ icon: Icon, text, tone }, index) => (
                  <li
                    key={text}
                    className="flex animate-rise items-center gap-3 text-sm"
                    style={delay(700 + index * 450)}
                  >
                    <span
                      className={cn("flex size-7 shrink-0 items-center justify-center rounded-full", tone)}
                    >
                      <Icon className="size-3.5" aria-hidden="true" />
                    </span>
                    {text}
                  </li>
                ))}
              </ol>
              <div
                className="mt-4 flex animate-rise items-center justify-between gap-2 rounded-2xl bg-ivory px-3 py-2.5"
                style={delay(2150)}
              >
                <span className="text-sm font-semibold">{t("confirm")}</span>
                <span className="flex gap-1.5 text-xs font-bold">
                  <span className="rounded-full bg-ink px-3 py-1.5 text-white">{t("yes")}</span>
                  <span className="rounded-full bg-white px-3 py-1.5 text-ink/60 ring-1 ring-ink/10">
                    {t("no")}
                  </span>
                </span>
              </div>
            </div>

            <div className="mt-4 rounded-3xl bg-white/70 p-4 ring-1 ring-ink/5">
              <div className="flex justify-between text-sm">
                <span className="text-muted">{t("attendance")}</span>
                <span className="font-bold">92%</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink/[0.06]">
                <div className="h-full w-[92%] rounded-full bg-linear-to-r from-emerald-400 to-emerald-600" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* WhatsApp update */}
      <div
        className="glass absolute -top-7 -left-4 w-[15.5rem] animate-rise rounded-2xl p-3 sm:-left-24"
        style={delay(1200)}
      >
        <div className="flex animate-float gap-2.5 motion-reduce:animate-none">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[#25d366] text-white">
            <MessageCircle className="size-4" aria-hidden="true" />
          </span>
          <span>
            <span className="block text-[11px] font-semibold text-muted">{t("toastFrom")}</span>
            <span className="mt-0.5 block text-[13px] leading-snug font-medium">{t("toastBody")}</span>
          </span>
        </div>
      </div>

      {/* Report card ready */}
      <div
        className="glass absolute -right-3 -bottom-6 animate-rise rounded-2xl px-3.5 py-3 sm:-right-16"
        style={delay(2600)}
      >
        <div className="flex animate-float items-center gap-2.5 [animation-delay:-4s] motion-reduce:animate-none">
          <span className="flex size-8 items-center justify-center rounded-xl bg-ink text-white">
            <ChartNoAxesCombined className="size-4" aria-hidden="true" />
          </span>
          <span className="text-[13px] font-semibold">{t("reportToast")}</span>
        </div>
      </div>
    </figure>
  );
}
