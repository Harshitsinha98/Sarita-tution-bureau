/** Tiny dependency-free SVG line chart of test percentages (baseline first). Server-rendered. */
export function ProgressChart({ points, label }: { points: { label: string; value: number }[]; label: string }) {
  if (points.length === 0) return null;
  const w = 320;
  const h = 140;
  const pad = 24;
  const step = points.length > 1 ? (w - pad * 2) / (points.length - 1) : 0;
  const y = (v: number) => h - pad - ((h - pad * 2) * Math.max(0, Math.min(100, v))) / 100;
  const coords = points.map((p, i) => ({ x: pad + i * step, y: y(p.value), ...p }));
  const path = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} className="h-auto w-full">
      {[0, 50, 100].map((g) => (
        <g key={g}>
          <line x1={pad} x2={w - pad} y1={y(g)} y2={y(g)} stroke="#e7e7f0" strokeDasharray="4 4" />
          <text x={2} y={y(g) + 4} fontSize="10" fill="#5b5f7a">
            {g}
          </text>
        </g>
      ))}
      <path d={path} fill="none" stroke="#5a45ee" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
      {coords.map((c, i) => (
        <g key={i}>
          <circle cx={c.x} cy={c.y} r="5" fill={i === 0 ? "#ff8a1f" : "#5a45ee"} />
          <text x={c.x} y={c.y - 10} fontSize="11" fontWeight="700" textAnchor="middle" fill="#10122b">
            {Math.round(c.value)}%
          </text>
          <text x={c.x} y={h - 6} fontSize="10" textAnchor="middle" fill="#5b5f7a">
            {c.label}
          </text>
        </g>
      ))}
    </svg>
  );
}
