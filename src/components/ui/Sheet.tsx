import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useDragControls, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';

/**
 * Adaptive overlay surface.
 * - variant "sheet": native-feeling bottom sheet with a drag handle (drag down to dismiss).
 * - variant "adaptive": bottom sheet below lg, centred lightbox at lg and up.
 * Focus is trapped inside and restored to the trigger on close.
 */
export function Sheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  variant = 'sheet',
  maxWidth = 'max-w-xl',
  bodyClassName = '',
  zIndex = 'z-[70]',
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  variant?: 'sheet' | 'adaptive';
  maxWidth?: string;
  bodyClassName?: string;
  zIndex?: string;
}) {
  return createPortal(
    <AnimatePresence>
      {open && (
        <SheetBody onClose={onClose} title={title} subtitle={subtitle} footer={footer} variant={variant} maxWidth={maxWidth} bodyClassName={bodyClassName} zIndex={zIndex}>
          {children}
        </SheetBody>
      )}
    </AnimatePresence>,
    document.body
  );
}

function SheetBody({
  onClose, title, subtitle, children, footer, variant, maxWidth, bodyClassName, zIndex,
}: {
  onClose: () => void; title: ReactNode; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode;
  variant: 'sheet' | 'adaptive'; maxWidth: string; bodyClassName: string; zIndex: string;
}) {
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  const drag = useDragControls();
  const reduce = useReducedMotion();
  const desktop = variant === 'adaptive' && window.matchMedia('(min-width: 1024px)').matches;

  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    panel.current?.focus({ preventScroll: true });
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  const motionProps = desktop
    ? { initial: reduce ? false : { opacity: 0, scale: 0.97, y: 8 }, animate: { opacity: 1, scale: 1, y: 0 }, exit: { opacity: 0, scale: 0.98, y: 4 }, transition: { duration: 0.22, ease: [0.16, 1, 0.3, 1] as const } }
    : { initial: reduce ? false : { y: '100%' }, animate: { y: 0 }, exit: { y: '100%' }, transition: { type: 'spring' as const, stiffness: 420, damping: 40, mass: 0.9 } };

  return (
    <div className={`fixed inset-0 ${zIndex} flex ${desktop ? 'items-center justify-center p-6' : 'items-end justify-center'}`}>
      <motion.div
        className="absolute inset-0 bg-ink-950/60 backdrop-blur-[2px]"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}
        onClick={onClose}
      />
      <motion.section
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        {...motionProps}
        drag={desktop ? false : 'y'}
        dragControls={drag}
        dragListener={false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.6 }}
        onDragEnd={(_, info) => { if (info.offset.y > 90 || info.velocity.y > 600) onClose(); }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') { event.stopPropagation(); onClose(); return; }
          if (event.key !== 'Tab') return;
          const focusable = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),[href]'));
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          if (event.shiftKey && (document.activeElement === first || document.activeElement === event.currentTarget)) { event.preventDefault(); last?.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
        }}
        className={`relative flex w-full ${maxWidth} flex-col overflow-hidden bg-white text-graphite-900 shadow-float focus:outline-none ${
          desktop ? 'max-h-[86vh] rounded-[20px]' : 'max-h-[88dvh] rounded-t-[22px]'
        }`}
      >
        {!desktop && (
          <div
            className="flex h-6 shrink-0 touch-none cursor-grab items-center justify-center active:cursor-grabbing"
            onPointerDown={(event) => drag.start(event)}
            aria-hidden="true"
          >
            <span className="h-1 w-10 rounded-full bg-graphite-900/15" />
          </div>
        )}
        <header
          className={`flex shrink-0 items-start justify-between gap-3 px-4 ${desktop ? 'pt-4' : ''} pb-3 sm:px-5`}
          onPointerDown={(event) => { if (!desktop && (event.target as HTMLElement).closest('button') === null) drag.start(event); }}
        >
          <div className="min-w-0">
            <h2 id={id} className="text-[15px] font-semibold leading-6 tracking-[-0.01em]">{title}</h2>
            {subtitle && <div className="mt-0.5 text-xs text-graphite-500">{subtitle}</div>}
          </div>
          <button type="button" onClick={onClose} aria-label="关闭" className="-mr-1 grid h-10 w-10 shrink-0 place-items-center rounded-full text-graphite-500 transition-colors hover:bg-paper-100 hover:text-graphite-900">
            <X className="h-[18px] w-[18px]" />
          </button>
        </header>
        <div className={`canvas-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 sm:px-5 ${footer ? 'pb-3' : 'pb-[max(16px,env(safe-area-inset-bottom))]'} ${bodyClassName}`}>
          {children}
        </div>
        {footer && (
          <footer className="shrink-0 border-t border-black/[0.06] bg-white px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:px-5">
            {footer}
          </footer>
        )}
      </motion.section>
    </div>
  );
}
