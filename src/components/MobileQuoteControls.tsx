import { useState, type CSSProperties, type ReactNode } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { Sheet } from './ui/Sheet';
import { useQuoteStore } from '../store/useQuoteStore';
import { PRICING_PRESETS, type TaxMode } from '../types/quote';

const taxOptions: TaxMode[] = ['none', 'normal_3', 'vat_13'];
const taxLabel: Record<TaxMode, string> = { none: '不含税', normal_3: '普票 3%', vat_13: '专票 13%' };
const pill = 'btn-paper h-8 shrink-0 whitespace-nowrap px-2.5';
const money = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY', minimumFractionDigits: 2 });

function MobileQuoteSheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  return <Sheet open onClose={close} title={title} bodyClassName="space-y-3 pt-1 text-sm">{children}</Sheet>;
}

function PricingSheet({ close }: { close: () => void }) {
  const percent = useQuoteStore((state) => state.globalMarkupPercent);
  const setPercent = useQuoteStore((state) => state.setGlobalMarkupPercent);
  const [precise, setPrecise] = useState(String(percent));
  const sliderValue = Math.min(160, Math.max(100, percent));
  const change = (value: number) => { setPercent(value); setPrecise(String(useQuoteStore.getState().globalMarkupPercent)); };
  const commit = () => { if (precise.trim() !== '' && Number.isFinite(Number(precise))) change(Number(precise)); else setPrecise(String(percent)); };
  return <MobileQuoteSheet title="调价设置" close={close}>
    <div className="grid grid-cols-2 gap-2">
      {PRICING_PRESETS.map((preset) => <button type="button" key={preset.code} onClick={() => change(preset.percent)} aria-pressed={percent === preset.percent}
        className={`${percent === preset.percent ? 'btn-ink' : 'btn-paper'} h-10 justify-between px-3`}>
        {preset.label}<span className="font-mono tabular-nums">{preset.percent}%</span>
      </button>)}
    </div>
    <div className="flex items-end gap-3">
      <label className="min-w-0 flex-1 text-xs text-graphite-500">全局系数滑块
        <input type="range" min={100} max={160} value={sliderValue} onChange={(event) => change(Number(event.target.value))}
          style={{ '--fill': `${((sliderValue - 100) / 60) * 100}%` } as CSSProperties} className="aperture-slider mt-1 block w-full" />
        <span className="flex justify-between font-mono tabular-nums"><span>100%</span><span>160%</span></span>
      </label>
      <label className="text-xs text-graphite-500">精准系数 %<input type="number" inputMode="numeric" min={100} max={200} value={precise}
        onChange={(event) => setPrecise(event.target.value)} onBlur={commit} onKeyDown={(event) => { if (event.key === 'Enter') commit(); }}
        className="mt-1 block h-10 w-20 rounded-lg border border-black/10 bg-paper-100 px-2 text-right font-mono text-sm text-graphite-900 tabular-nums" /></label>
    </div>
    <button type="button" className="btn-ink h-10 w-full" onClick={() => { commit(); close(); }}>完成</button>
  </MobileQuoteSheet>;
}

export function MobileQuoteActions() {
  const [pricing, setPricing] = useState(false);
  const { globalMarkupPercent, taxMode, setTaxMode, setCatalogDrawerOpen } = useQuoteStore();
  return <div className="flex shrink-0 items-center gap-1.5 lg:hidden">
    <button type="button" className={pill} onClick={() => setPricing(true)} aria-expanded={pricing}>调价 <span className="font-mono tabular-nums">{globalMarkupPercent}%</span></button>
    <button type="button" className={pill} title="点击切换税率" onClick={() => setTaxMode(taxOptions[(taxOptions.indexOf(taxMode) + 1) % taxOptions.length])}>
      {taxLabel[taxMode]}<ChevronDown size={12} />
    </button>
    <button type="button" className="btn-ink h-8 shrink-0 whitespace-nowrap px-2.5" onClick={() => setCatalogDrawerOpen(true)}><Plus size={13} />选品</button>
    {pricing && <PricingSheet close={() => setPricing(false)} />}
  </div>;
}

type SettlementProps = {
  total: number; count: number; canWipe: boolean; wipeDiscount: number;
  wipe: () => void; undoWipe: () => void; exportQuote: () => void;
  internal?: { margin: number; cost: number; profit: number; floor: number; approver: string;
    badge: string; label: string; needsReview: boolean; discount: number; exportInternal: () => void };
};

export function MobileQuoteSettlement({ total, count, canWipe, wipeDiscount, wipe, undoWipe, exportQuote, internal }: SettlementProps) {
  const [open, setOpen] = useState(false);
  const closeSheet = () => setOpen(false);
  return <>
    <div className={`mobile-settlement flex h-[58px] shrink-0 items-center gap-2 border-t border-black/[0.07] bg-white px-3 lg:hidden ${internal ? '' : 'mb-[env(safe-area-inset-bottom)]'}`} aria-label="报价结算栏">
      <button type="button" onClick={() => setOpen(true)} className="flex min-w-0 flex-col items-start justify-center py-1 text-left" aria-expanded={open}>
        <strong className="max-w-full font-mono text-base font-bold leading-5 tabular-nums text-graphite-900" style={total >= 100_000_000 ? { fontSize: 12, letterSpacing: '-0.04em' } : undefined}>{money.format(total)}</strong>
        <span className="text-[11px] text-graphite-500">共 {count} 项</span>
      </button>
      {internal && <button type="button" onClick={() => setOpen(true)} className={`inline-flex h-8 shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full px-1.5 text-[11px] ${internal.badge}`} aria-expanded={open}>
        毛利 <span className="font-mono tabular-nums">{internal.margin.toFixed(1)}%</span><ChevronDown size={10} />
      </button>}
      <button type="button" disabled={!count} className="btn-ink ml-auto h-9 shrink-0 whitespace-nowrap px-2.5" onClick={exportQuote}>导出报价单</button>
    </div>
    {open && <MobileQuoteSheet title={internal ? '利润核算与快捷操作' : '报价快捷操作'} close={closeSheet}>
      <div className="flex items-center justify-between gap-2"><span>最终总价</span><strong className="font-mono font-bold tabular-nums">{money.format(total)}</strong></div>
      {internal && <>
        <div className="flex items-center justify-between gap-2"><span>综合毛利率</span><span className={`rounded-full px-2 py-0.5 font-mono tabular-nums ${internal.badge}`}>{internal.margin.toFixed(1)}% · {internal.label}</span></div>
        {count > 0 && internal.margin < internal.floor && <p role="alert" className="rounded-lg bg-signal/10 px-3 py-2 text-xs text-signal">触及利润红线 {internal.floor}%，请核对或报{internal.approver}特批。</p>}
        {internal.needsReview && <p role="alert" className="rounded-lg bg-warn/10 px-3 py-2 text-xs text-warn">优惠与抹零已超过未税小计，请重新确认。</p>}
        <div className="flex justify-between"><span>批发总成本</span><span className="font-mono tabular-nums">{money.format(internal.cost)}</span></div>
        <div className="flex justify-between"><span>预计毛利额</span><span className="font-mono tabular-nums">{money.format(internal.profit)}</span></div>
        {internal.discount > 0 && <div className="flex justify-between"><span>整单优惠</span><span className="font-mono tabular-nums">−{money.format(internal.discount)}</span></div>}
      </>}
      <div className="flex flex-wrap gap-2 border-t border-black/10 pt-3">
        <button type="button" disabled={!wipeDiscount && !canWipe} className="btn-paper h-10 px-3" onClick={wipeDiscount ? undoWipe : wipe}>{wipeDiscount ? '撤销抹零' : '一键抹零'}</button>
        {internal && <button type="button" disabled={!count} className="btn-paper h-10 px-3" onClick={() => { closeSheet(); internal.exportInternal(); }}>导出内部底表</button>}
      </div>
    </MobileQuoteSheet>}
  </>;
}
