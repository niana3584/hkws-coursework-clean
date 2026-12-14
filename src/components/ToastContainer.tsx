import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useToastStore } from '../store/useToastStore';

const TONE_META = {
  success: {
    icon: <CheckCircle2 className="h-4 w-4 shrink-0 text-ok-soft" />,
    iconWrap: 'bg-ok/20 ring-1 ring-inset ring-ok-soft/35',
    ring: 'ring-white/15',
    bar: 'bg-ok-soft',
  },
  warning: {
    icon: <AlertTriangle className="h-4 w-4 shrink-0 text-signal-soft" />,
    iconWrap: 'bg-signal/20 ring-1 ring-inset ring-signal-soft/40',
    ring: 'ring-signal-soft/35',
    bar: 'bg-signal-soft',
  },
  info: {
    icon: <Info className="h-4 w-4 shrink-0 text-steel-soft" />,
    iconWrap: 'bg-steel/20 ring-1 ring-inset ring-steel-soft/35',
    ring: 'ring-white/15',
    bar: 'bg-steel-soft',
  },
} as const;

/**
 * High-contrast obsidian notifications floating below the top bar —
 * rock-solid legibility over both bright drafting paper and dark optical surfaces.
 */
export function ToastContainer() {
  const { toasts, dismissToast } = useToastStore();

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-[74px] z-[90] flex flex-col items-center gap-2.5 px-3 lg:items-end lg:px-6"
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => {
          const meta = TONE_META[t.type];
          return (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ type: 'spring', stiffness: 440, damping: 32 }}
              className={`pointer-events-auto relative flex max-w-[min(92vw,460px)] items-center gap-3 overflow-hidden rounded-2xl bg-[#15181E] py-2.5 pl-4 pr-2.5 text-fog-50 shadow-[0_16px_38px_-8px_rgba(0,0,0,0.60),0_4px_12px_rgba(0,0,0,0.28)] ring-1 ${meta.ring}`}
            >
              <span aria-hidden="true" className={`absolute inset-y-2 left-0 w-[3px] rounded-r-full ${meta.bar}`} />
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-xl ${meta.iconWrap}`}>
                {meta.icon}
              </span>
              <span className="flex-1 text-sm font-medium leading-relaxed text-fog-50">
                {t.title}
              </span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="ml-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg text-fog-400 transition-colors hover:bg-white/10 hover:text-white"
                aria-label="关闭通知"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
