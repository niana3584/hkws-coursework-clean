import { motion } from 'framer-motion';

interface MarginDialProps {
  value: number;
  redline: number;
  healthy?: number;
  max?: number;
  size?: number;
  color: string;
}

const START = 150;
const SWEEP = 240;

function polar(cx: number, cy: number, r: number, deg: number) {
  const rad = (deg * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)] as const;
}

/**
 * A lens-focus-ring style gauge for gross margin. The arc fills from the
 * left detent; a signal-red tick marks the company redline.
 */
export function MarginDial({
  value,
  redline,
  healthy = 15,
  max = 30,
  size = 64,
  color,
}: MarginDialProps) {
  const cx = 32;
  const cy = 32;
  const r = 25;
  const [sx, sy] = polar(cx, cy, r, START);
  const [ex, ey] = polar(cx, cy, r, START + SWEEP);
  const arc = `M${sx} ${sy} A${r} ${r} 0 1 1 ${ex} ${ey}`;
  const frac = Math.max(0, Math.min(1, value / max));

  const tick = (pct: number, len: number) => {
    const deg = START + SWEEP * Math.max(0, Math.min(1, pct / max));
    const [x1, y1] = polar(cx, cy, r - 5.5, deg);
    const [x2, y2] = polar(cx, cy, r - 5.5 - len, deg);
    return { x1, y1, x2, y2 };
  };

  const minorTicks = Array.from({ length: 13 }, (_, i) => (i * max) / 12);
  const red = tick(redline, 4);
  const ok = tick(healthy, 3);

  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      {minorTicks.map((p) => {
        const t = tick(p, 1.6);
        return (
          <line
            key={p}
            {...t}
            stroke="#0F1113"
            strokeOpacity={0.18}
            strokeWidth={0.8}
            strokeLinecap="round"
          />
        );
      })}
      <path d={arc} stroke="rgba(15,17,19,0.08)" strokeWidth={4.5} strokeLinecap="round" fill="none" />
      <motion.path
        d={arc}
        pathLength={100}
        fill="none"
        stroke={color}
        strokeWidth={4.5}
        strokeLinecap="round"
        initial={false}
        animate={{ strokeDasharray: `${Math.max(0.01, frac * 100)} 100`, stroke: color }}
        transition={{ type: 'spring', stiffness: 120, damping: 22 }}
      />
      <line {...ok} stroke="#15803D" strokeOpacity={0.55} strokeWidth={1.2} strokeLinecap="round" />
      <line {...red} stroke="#E5322D" strokeWidth={1.6} strokeLinecap="round" />
    </svg>
  );
}
