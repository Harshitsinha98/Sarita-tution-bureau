import { cn } from "@/lib/utils";

/**
 * Line silhouette of the Varanasi ghats: temple spires, chhatris, houses and the steps down to
 * the Ganga, with three slow water lines. Drawn in code (no image download), decorative only.
 */
const BASE = 150;

function temple(x: number, w: number, h: number) {
  const body = BASE - h * 0.42;
  const mid = x + w / 2;
  return [
    `M${x} ${BASE}V${body}H${x + w}V${BASE}Z`,
    `M${x + w * 0.12} ${body}Q${x + w * 0.16} ${BASE - h * 0.78} ${mid} ${BASE - h}Q${x + w * 0.84} ${BASE - h * 0.78} ${x + w * 0.88} ${body}Z`,
    `M${mid - 2} ${BASE - h}h4v-${h * 0.08}h-4Z`,
  ].join("");
}

function chhatri(x: number, w: number, h: number) {
  const top = BASE - h;
  return `M${x} ${BASE}V${top + w * 0.5}H${x + w}V${BASE}ZM${x - 3} ${top + w * 0.5}A${w / 2 + 3} ${w / 2 + 3} 0 0 1 ${x + w + 3} ${top + w * 0.5}Z`;
}

function house(x: number, w: number, h: number) {
  return `M${x} ${BASE}V${BASE - h}H${x + w}V${BASE}Z`;
}

const BACK = [
  house(0, 70, 58),
  temple(62, 46, 96),
  house(104, 80, 64),
  chhatri(186, 26, 72),
  house(214, 90, 52),
  temple(300, 56, 118),
  house(352, 70, 70),
  house(420, 64, 48),
  temple(482, 40, 84),
  house(520, 96, 62),
  chhatri(618, 30, 80),
  house(650, 74, 56),
  temple(720, 62, 128),
  house(780, 88, 66),
  house(866, 58, 50),
  temple(922, 44, 92),
  house(964, 86, 60),
  chhatri(1052, 26, 70),
  house(1080, 76, 54),
  temple(1154, 54, 110),
  house(1206, 92, 64),
  house(1296, 60, 50),
  temple(1354, 42, 88),
  house(1394, 46, 58),
].join("");

const FRONT = [
  house(20, 110, 34),
  chhatri(140, 22, 52),
  house(168, 120, 30),
  temple(292, 34, 70),
  house(330, 130, 36),
  house(466, 90, 26),
  chhatri(560, 24, 54),
  house(590, 150, 32),
  temple(744, 38, 78),
  house(786, 120, 34),
  house(910, 100, 28),
  chhatri(1014, 22, 50),
  house(1040, 140, 30),
  temple(1184, 34, 66),
  house(1222, 120, 36),
  house(1346, 94, 28),
].join("");

export function GhatSkyline({ className, tone = "ink" }: { className?: string; tone?: "ink" | "light" }) {
  const fill = tone === "ink" ? "rgb(16 18 43)" : "rgb(255 255 255)";
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1440 210"
      preserveAspectRatio="xMidYMax slice"
      className={cn("w-full", className)}
    >
      <path d={BACK} fill={fill} fillOpacity={tone === "ink" ? 0.06 : 0.1} />
      <path d={FRONT} fill={fill} fillOpacity={tone === "ink" ? 0.09 : 0.14} />
      {[0, 1, 2, 3].map((i) => (
        <rect
          key={i}
          x="0"
          y={BASE + 4 + i * 7}
          width="1440"
          height="2.5"
          fill={fill}
          fillOpacity={0.07 - i * 0.012}
        />
      ))}
      <g
        className="animate-drift motion-reduce:animate-none"
        fill="none"
        stroke={fill}
        strokeOpacity={tone === "ink" ? 0.12 : 0.2}
        strokeWidth="1.5"
      >
        <path d="M-40 188 Q 80 182 200 188 T 440 188 T 680 188 T 920 188 T 1160 188 T 1400 188 T 1640 188" />
        <path
          d="M-80 198 Q 40 193 160 198 T 400 198 T 640 198 T 880 198 T 1120 198 T 1360 198 T 1600 198"
          strokeOpacity={tone === "ink" ? 0.08 : 0.14}
        />
      </g>
    </svg>
  );
}
