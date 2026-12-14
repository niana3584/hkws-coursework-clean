import { useEffect } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';

const SPRING = {
  stiffness: 340,
  damping: 36,
  mass: 0.45,
  restDelta: 0.001,
  restSpeed: 0.001,
};

function useSprungValue(value: number) {
  const mv = useMotionValue(value);
  const spring = useSpring(mv, SPRING);
  useEffect(() => {
    mv.set(value);
  }, [value, mv]);
  return spring;
}

/**
 * Money with Apple-store typography: a quiet currency glyph, a confident
 * integer, and lighter cents — tweened crisply without phantom cent flicker
 * when rolling between whole-yuan figures.
 */
export function AnimatedMoney({
  value,
  className = '',
  symbolClassName = 'mr-0.5 text-[0.65em] font-medium opacity-55',
  centsClassName = 'text-[0.62em] font-medium opacity-45',
}: {
  value: number;
  className?: string;
  symbolClassName?: string;
  centsClassName?: string;
}) {
  const hasRealCents = Math.abs(Math.round(value * 100) % 100) > 0;
  const spring = useSprungValue(value);

  const sign = useTransform(spring, (v): string => (v < -0.004 ? '−' : ''));
  const integer = useTransform(spring, (v) => {
    if (!hasRealCents) {
      return Math.round(Math.abs(v)).toLocaleString('zh-CN');
    }
    const cents = Math.round(Math.abs(v) * 100);
    return Math.floor(cents / 100).toLocaleString('zh-CN');
  });
  const decimals = useTransform(spring, (v) => {
    if (!hasRealCents) return '.00';
    const cents = Math.round(Math.abs(v) * 100) % 100;
    return `.${String(cents).padStart(2, '0')}`;
  });

  return (
    <span className={`inline-flex items-baseline whitespace-nowrap font-mono tabular-nums ${className}`}>
      <motion.span>{sign}</motion.span>
      <span className={symbolClassName}>¥</span>
      <motion.span>{integer}</motion.span>
      <motion.span className={centsClassName}>{decimals}</motion.span>
    </span>
  );
}

export function AnimatedNumber({
  value,
  format,
  className = '',
}: {
  value: number;
  format: (v: number) => string;
  className?: string;
}) {
  const spring = useSprungValue(value);
  const text = useTransform(spring, format);
  return <motion.span className={`font-mono tabular-nums ${className}`}>{text}</motion.span>;
}

/** Static money (no tween) with the same typographic treatment */
export function Money({
  value,
  className = '',
  decimals = false,
}: {
  value: number;
  className?: string;
  decimals?: boolean;
}) {
  const cents = Math.round(Math.abs(value) * 100);
  const int = Math.floor(cents / 100).toLocaleString('zh-CN');
  const dec = String(cents % 100).padStart(2, '0');
  return (
    <span className={`inline-flex items-baseline whitespace-nowrap font-mono tabular-nums ${className}`}>
      {value < 0 && '−'}
      <span className="mr-[1px] text-[0.8em] opacity-50">¥</span>
      <span>{int}</span>
      {decimals && <span className="text-[0.8em] opacity-50">.{dec}</span>}
    </span>
  );
}
