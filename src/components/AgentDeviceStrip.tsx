import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { resolveCatalogProduct } from '../services/productImages';
import type { ProductCategory } from '../types/quote';
import { ProductThumb } from './ui/ProductThumb';

export interface StripDevice {
  productId: string;
  model: string;
  name: string;
  quantity: number;
  unit: string;
  category?: ProductCategory;
  action?: 'add' | 'set' | 'remove';
}

const COLLAPSED = 4;

const actionBadge = {
  add: { label: (q: number) => `+${q}`, cls: 'bg-ok/[0.14] text-ok-soft ring-ok-soft/25' },
  set: { label: (q: number) => `=${q}`, cls: 'bg-steel/[0.16] text-steel-soft ring-steel-soft/25' },
  remove: { label: () => '移除', cls: 'bg-signal/[0.14] text-signal-soft ring-signal-soft/25' },
} as const;

/**
 * Compact device manifest under an AI bubble: 44px rows, 34px thumbs.
 * More than four devices collapse behind a disclosure so the conversation never balloons.
 */
export function AgentDeviceStrip({ devices, tone = 'ok', label }: { devices: StripDevice[]; tone?: 'ok' | 'warn'; label?: string }) {
  const [expanded, setExpanded] = useState(false);
  if (!devices.length) return null;
  const visible = expanded ? devices : devices.slice(0, COLLAPSED);
  const hidden = devices.length - COLLAPSED;

  return (
    <div className="wb-device-strip overflow-hidden rounded-xl bg-black/[0.22] ring-1 ring-inset ring-white/[0.06]">
      {label && (
        <div className="flex items-center justify-between px-2.5 pb-1 pt-2 text-[10.5px] font-medium text-fog-500">
          <span>{label}</span>
          <span className="font-mono tabular-nums">{devices.length} 款</span>
        </div>
      )}
      <ul className="divide-y divide-white/[0.05]">
        {visible.map((d) => {
          const category = d.category ?? resolveCatalogProduct(d)?.category ?? 'service';
          const badge = actionBadge[d.action ?? 'add'];
          return (
            <li key={`${d.productId}-${d.action}`} className="flex h-11 items-center gap-2.5 px-2">
              <ProductThumb productId={d.productId} model={d.model} name={d.name} category={category} unit={d.unit} quantity={d.action === 'remove' ? undefined : d.quantity} size={34} tone="ink" />
              <div className="min-w-0 flex-1 leading-tight">
                <div className={`truncate font-mono text-[11.5px] font-semibold ${d.action === 'remove' ? 'text-fog-500 line-through decoration-fog-600' : 'text-fog-50'}`}>{d.model}</div>
                <div className="truncate text-[11px] text-fog-400">{d.name}</div>
              </div>
              <span className={`inline-flex h-6 shrink-0 items-center rounded-md px-1.5 font-mono text-[11px] font-semibold tabular-nums ring-1 ring-inset ${tone === 'warn' && d.action !== 'remove' ? 'bg-warn/[0.14] text-warn-soft ring-warn-soft/25' : badge.cls}`}>
                {badge.label(d.quantity)}{d.action !== 'remove' && <span className="ml-0.5 font-sans font-normal opacity-70">{d.unit}</span>}
              </span>
            </li>
          );
        })}
      </ul>
      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          aria-expanded={expanded}
          className="flex h-9 w-full items-center justify-center gap-1 border-t border-white/[0.05] text-[11px] font-medium text-fog-400 transition-colors hover:bg-white/[0.03] hover:text-fog-50"
        >
          {expanded ? '收起' : `展开其余 ${hidden} 项`}
          <ChevronDown className={`h-3 w-3 transition-transform ${expanded ? 'rotate-180' : ''}`} />
        </button>
      )}
    </div>
  );
}
