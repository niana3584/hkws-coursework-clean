import { useMemo } from 'react';

interface ApertureMarkProps {
  size?: number;
  className?: string;
  /** Breathing halo around the iris — the "recording" heartbeat of the brand */
  live?: boolean;
  /** Slowly rotate the blades (used on boot / loading states) */
  spin?: boolean;
  /** Stroke opacity of the outer ring and blades */
  ringOpacity?: number;
  bladeOpacity?: number;
}

const C = 16;
const RING_R = 13;
const HEX_R = 4.7;

function buildBlades(): string {
  const verts = Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 6;
    return [HEX_R * Math.cos(a), HEX_R * Math.sin(a)] as const;
  });
  const segments: string[] = [];
  for (let i = 0; i < 6; i++) {
    const [x0, y0] = verts[i];
    const [x1, y1] = verts[(i + 1) % 6];
    const len = Math.hypot(x1 - x0, y1 - y0);
    const dx = (x1 - x0) / len;
    const dy = (y1 - y0) / len;
    // Extend the hexagon edge past the next vertex until it meets the ring.
    const dot = x1 * dx + y1 * dy;
    const t = -dot + Math.sqrt(dot * dot - (x1 * x1 + y1 * y1) + (RING_R - 0.6) ** 2);
    const ex = x1 + dx * t;
    const ey = y1 + dy * t;
    segments.push(
      `M${(C + x0).toFixed(2)} ${(C + y0).toFixed(2)}L${(C + ex).toFixed(2)} ${(C + ey).toFixed(2)}`
    );
  }
  return segments.join('');
}

/**
 * The 智眸 mark: a six-blade camera aperture with a signal-red iris.
 * Drawn in currentColor so it adapts to ink or paper surfaces.
 */
export function ApertureMark({
  size = 28,
  className = '',
  live = false,
  spin = false,
  ringOpacity = 0.9,
  bladeOpacity = 0.55,
}: ApertureMarkProps) {
  const blades = useMemo(buildBlades, []);

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 overflow-visible ${className}`}
    >
      {/* Outer optical barrel */}
      <circle cx={C} cy={C} r={RING_R} stroke="currentColor" strokeOpacity={ringOpacity} strokeWidth={1.35} />

      {/* Counter-rotating precision focus arc when live or spinning */}
      {(live || spin) && (
        <g
          className="animate-reverse-spin"
          style={{ transformOrigin: '16px 16px', transformBox: 'view-box' }}
        >
          <circle
            cx={C}
            cy={C}
            r={RING_R + 1.6}
            stroke="#E5322D"
            strokeOpacity={0.55}
            strokeWidth={1}
            strokeDasharray="12 29"
            strokeLinecap="round"
          />
        </g>
      )}

      {/* Six-blade iris diaphragm — fluid continuous rotation when live, faster when thinking */}
      <g
        className={spin ? 'animate-slow-spin' : live ? 'animate-ambient-spin' : undefined}
        style={{ transformOrigin: '16px 16px', transformBox: 'view-box' }}
      >
        <path
          d={blades}
          stroke="currentColor"
          strokeOpacity={bladeOpacity}
          strokeWidth={1.15}
          strokeLinecap="round"
        />
      </g>

      {/* Signal-red radar ripple + soft breathing glow */}
      {live && (
        <>
          <circle
            cx={C}
            cy={C}
            r={3.2}
            stroke="#FF5B52"
            strokeWidth={1.1}
            className="animate-iris-radar"
            style={{ transformOrigin: '16px 16px', transformBox: 'view-box' }}
          />
          <circle
            cx={C}
            cy={C}
            r={3.6}
            fill="#E5322D"
            className="animate-iris-breathe"
            style={{ transformOrigin: '16px 16px', transformBox: 'view-box' }}
          />
        </>
      )}

      {/* Optical ruby sensor core */}
      <circle cx={C} cy={C} r={2.7} fill="#E5322D" />
      <circle cx={15.1} cy={15.1} r={0.75} fill="#FFE4E2" fillOpacity={0.85} />
    </svg>
  );
}
