import { ReactNode, useId } from 'react';
import { motion } from 'framer-motion';

export interface SegmentedOption<T extends string | number> {
  value: T;
  label: ReactNode;
  title?: string;
}

interface SegmentedProps<T extends string | number> {
  /** Unique id so the sliding thumb animates only within this control */
  id: string;
  value: T;
  options: SegmentedOption<T>[];
  onChange: (value: T) => void;
  tone?: 'paper' | 'ink';
  size?: 'sm' | 'md';
  fullWidth?: boolean;
  className?: string;
  ariaLabel?: string;
}

const SPRING = { type: 'spring', stiffness: 520, damping: 40, mass: 0.8 } as const;

/**
 * Apple-style segmented control with a physically sliding thumb.
 */
export function Segmented<T extends string | number>({
  id,
  value,
  options,
  onChange,
  tone = 'paper',
  size = 'sm',
  fullWidth = false,
  className = '',
  ariaLabel,
}: SegmentedProps<T>) {
  const instanceId = useId();
  const isInk = tone === 'ink';
  const track = isInk
    ? 'bg-white/[0.055] ring-1 ring-inset ring-white/[0.09]'
    : 'bg-black/[0.045] ring-1 ring-inset ring-black/[0.03]';
  const thumb = isInk
    ? 'bg-ink-600 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_1px_3px_rgba(0,0,0,0.5)]'
    : 'bg-white shadow-thumb';
  const heights = size === 'md' ? 'h-10 text-sm' : 'h-8 text-xs';

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={`relative ${fullWidth ? 'flex w-full' : 'inline-flex'} items-stretch gap-0.5 rounded-[10px] p-[3px] ${track} ${className}`}
    >
      {options.map((opt, index) => {
        const active = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            title={opt.title}
            onClick={() => onChange(opt.value)}
            onKeyDown={(event) => {
              const offsets: Record<string, number> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
              const offset = offsets[event.key];
              let next: number;
              if (event.key === 'Home') next = 0;
              else if (event.key === 'End') next = options.length - 1;
              else if (offset) next = (index + offset + options.length) % options.length;
              else return;
              event.preventDefault();
              onChange(options[next].value);
              event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();
            }}
            className={`relative ${fullWidth ? 'flex-1' : ''} ${heights} select-none whitespace-nowrap rounded-[7px] px-2.5 font-medium transition-colors duration-200 ${
              isInk
                ? active
                  ? 'text-fog-50'
                  : 'text-fog-400 hover:text-fog-200'
                : active
                ? 'text-graphite-900'
                : 'text-graphite-500 hover:text-graphite-900'
            }`}
          >
            {active && (
              <motion.span
                layoutId={`seg-thumb-${id}-${instanceId}`}
                transition={SPRING}
                className={`absolute inset-0 rounded-[7px] ${thumb}`}
              />
            )}
            <span className="relative z-10 inline-flex h-full items-center justify-center gap-1.5">
              {opt.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
