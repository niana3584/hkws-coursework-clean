import { motion } from 'framer-motion';
import { Bot, FileSpreadsheet, MessageSquareQuote } from 'lucide-react';
import { useQuoteStore } from '../store/useQuoteStore';
import { MobileTab } from '../types/quote';

const TABS: Array<{ id: MobileTab; label: string; icon: typeof Bot }> = [
  { id: 'agent', label: 'AI 配单', icon: Bot },
  { id: 'quote', label: '报价单', icon: FileSpreadsheet },
  { id: 'scripts', label: '话术箱', icon: MessageSquareQuote },
];

/**
 * Floating glass tab bar for single-hand field use.
 */
export function MobileNav() {
  const { mobileTab, setMobileTab, items } = useQuoteStore();
  const itemCount = items.length;

  return (
    <nav className="relative z-40 shrink-0 select-none px-3 pb-[max(10px,env(safe-area-inset-bottom))] pt-2 lg:hidden">
      <div className="mx-auto grid h-[56px] max-w-md grid-cols-3 rounded-[20px] bg-ink-850/90 p-1.5 shadow-ink-float ring-1 ring-white/10 backdrop-blur-2xl">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = mobileTab === tab.id;
          const badge = tab.id === 'quote' ? itemCount : 0;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMobileTab(tab.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-0.5 rounded-[14px] transition-colors duration-200 ${
                active ? 'text-fog-50' : 'text-fog-400 active:text-fog-200'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="mobile-tab-pill"
                  transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                  className="absolute inset-0 rounded-[14px] bg-white/[0.07] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                />
              )}
              <span className="relative">
                <Icon className="h-[19px] w-[19px]" strokeWidth={active ? 2.1 : 1.8} />
                {badge > 0 && (
                  <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-signal px-1 font-mono text-[9px] font-bold leading-none text-white ring-2 ring-ink-850">
                    {badge}
                  </span>
                )}
              </span>
              <span className="relative text-xs font-medium">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
