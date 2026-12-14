import { ArrowRightLeft, BadgeCheck, CalendarDays, EyeOff, FileSpreadsheet, Hash, ShieldCheck } from 'lucide-react';
import type { customerQuoteLine, PublicQuoteComparison } from '../domain/quotePlanning';
import { lineSubtotal, type QuoteSummaryMetrics } from '../domain/quotePricing';
import { useAppConfigStore } from '../store/useAppConfigStore';
import { CATEGORY_META, TAX_CONFIG, type QuoteDocument } from '../types/quote';
import { toChineseUppercaseAmount } from '../utils/chineseAmount';
import { Money } from './ui/AnimatedNumber';
import { ApertureMark } from './ui/ApertureMark';
import { HikvisionLogo } from './ui/HikvisionLogo';
import { ProductThumb } from './ui/ProductThumb';

const money = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' });
const dateFormat = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });

/**
 * The customer-facing proposal. Receives only the public projection of each line
 * (no cost, markup or margin), so nothing internal can leak into this view.
 */
export function CustomerQuoteView({ quote, metrics, comparison, exit, exportQuote, productRefs = [] }: {
  quote: Pick<QuoteDocument, 'quoteNo' | 'projectName' | 'taxMode'> & { items: ReturnType<typeof customerQuoteLine>[] };
  metrics: Pick<QuoteSummaryMetrics, 'finalTotal'>;
  comparison?: PublicQuoteComparison;
  exit: () => void;
  exportQuote: () => void;
  /** Parallel to quote.items; used only to look up product images. */
  productRefs?: Array<{ productId: string }>;
}) {
  const tenant = useAppConfigStore((state) => state.tenant);
  const { items } = quote;
  const totalUnits = items.reduce((sum, line) => sum + line.quantity, 0);
  const tax = TAX_CONFIG[quote.taxMode];
  const today = new Date();
  const validDays = tenant.defaultValidDays || 7;
  const validUntil = new Date(today.getTime() + validDays * 86_400_000);

  return <div className="flex h-full flex-col bg-[#eef0f3] text-graphite-900">
    <div className="flex h-11 shrink-0 items-center justify-between gap-2 bg-[#111318] px-3 text-white sm:px-5">
      <span className="inline-flex min-w-0 items-center gap-2 text-[12px] text-fog-200">
        <span className="relative grid h-5 w-5 shrink-0 place-items-center rounded-full bg-ok/25 text-ok-soft"><EyeOff className="h-3 w-3" /></span>
        <span className="truncate"><span className="font-medium text-white">客户演示模式</span><span className="hidden sm:inline"> · 底价、系数、毛利与内部导出已全部隐藏</span></span>
      </span>
      <button type="button" className="inline-flex h-8 shrink-0 items-center rounded-full bg-white/10 px-3 text-[12px] font-medium text-white ring-1 ring-inset ring-white/15 transition-colors hover:bg-white/15" onClick={exit}>切回核算态</button>
    </div>

    <div className="canvas-scroll min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6 sm:py-8">
      <article className="mx-auto w-full max-w-[920px] overflow-hidden rounded-[20px] bg-white shadow-[0_0_0_1px_rgba(17,19,24,0.05),0_24px_60px_-30px_rgba(17,19,24,0.35)]">
        {/* Letterhead */}
        <header className="relative overflow-hidden bg-[#111318] px-5 pb-6 pt-5 text-white sm:px-9 sm:pb-8 sm:pt-7">
          <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[radial-gradient(circle,rgba(229,50,45,0.28),transparent_65%)]" />
          <div aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full border border-white/[0.06]" />
          <div className="relative flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <ApertureMark size={34} live className="text-fog-50" />
              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold">{tenant.companyName}</p>
                <p className="truncate text-[12px] text-fog-400">{tenant.servicePromiseLine || tenant.headerSubtitle}</p>
              </div>
            </div>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/[0.06] px-3 py-1 ring-1 ring-inset ring-white/10">
              <HikvisionLogo height={11} tone="dark" />
              <span className="h-2.5 w-px bg-white/15" />
              <span className="text-[11px] font-medium text-fog-300">授权经销</span>
            </span>
          </div>

          <div className="relative mt-7 sm:mt-9">
            <p className="font-mono text-[11px] font-medium tracking-[0.24em] text-signal-soft">QUOTATION · 报价方案</p>
            <h1 className="mt-2 text-[22px] font-semibold leading-tight tracking-[-0.01em] sm:text-[30px]">{quote.projectName || '项目报价方案'}</h1>
            <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 text-[12px] sm:flex sm:flex-wrap sm:gap-x-9">
              <div><dt className="flex items-center gap-1 text-fog-500"><Hash className="h-3 w-3" />报价编号</dt><dd className="mt-0.5 font-mono text-[13px] text-fog-50">{quote.quoteNo}</dd></div>
              <div><dt className="flex items-center gap-1 text-fog-500"><CalendarDays className="h-3 w-3" />报价日期</dt><dd className="mt-0.5 text-[13px] text-fog-50">{dateFormat.format(today)}</dd></div>
              <div><dt className="flex items-center gap-1 text-fog-500"><BadgeCheck className="h-3 w-3" />有效期至</dt><dd className="mt-0.5 text-[13px] text-fog-50">{dateFormat.format(validUntil)}（{validDays} 天）</dd></div>
              <div><dt className="flex items-center gap-1 text-fog-500"><FileSpreadsheet className="h-3 w-3" />计价口径</dt><dd className="mt-0.5 text-[13px] text-fog-50">{tax.shortLabel}</dd></div>
            </dl>
          </div>
        </header>

        {/* Comparison */}
        {comparison && <section aria-label="客户方案对比" className="mx-5 mt-5 rounded-[14px] bg-[#f6f7f9] p-4 text-[13px] sm:mx-9">
          <h2 className="flex items-center gap-1.5 font-semibold"><ArrowRightLeft className="h-4 w-4 text-steel" />方案调整对比</h2>
          <p className="mt-1.5 font-mono tabular-nums text-graphite-700">原方案 {money.format(comparison.beforeTotal)} → 当前方案 {money.format(comparison.afterTotal)} · 差额 {money.format(comparison.priceDifference)}</p>
          <ul className="mt-2 space-y-1">
            {comparison.changes.map((row, index) => <li key={index} className="text-graphite-700">{row.service ? '服务 · ' : ''}{row.name} <span className="font-mono text-graphite-500">{row.model}</span> · 数量 {row.before} → {row.after}</li>)}
          </ul>
        </section>}

        {/* Line items */}
        <section aria-label="报价明细" className="px-3 pt-4 sm:px-9 sm:pt-7">
          <div className="mb-2 flex items-baseline justify-between px-2 sm:px-0">
            <h2 className="text-[15px] font-semibold">设备与服务明细</h2>
            <p className="text-[12px] text-graphite-500">共 {items.length} 项 · {totalUnits} 件</p>
          </div>
          <div className="hidden grid-cols-[minmax(0,1fr)_96px_110px_120px] gap-4 border-b border-black/[0.07] px-2 pb-2 text-[11.5px] font-medium text-graphite-500 sm:grid">
            <span>产品</span><span className="text-right">数量</span><span className="text-right">单价</span><span className="text-right">小计</span>
          </div>
          <ul className="divide-y divide-black/[0.06]">
            {items.map((line, index) => {
              const subtotal = lineSubtotal(line.customerUnitPrice, line.quantity);
              return <li key={index} className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-3 px-2 py-3.5 sm:grid-cols-[minmax(0,1fr)_96px_110px_120px] sm:items-center sm:gap-4">
                <div className="flex min-w-0 items-start gap-3 sm:col-span-1">
                  <ProductThumb productId={productRefs[index]?.productId} model={line.model} name={line.name} category={line.category} specs={line.specs} unit={line.unit} isCustom={line.isCustom} quantity={line.quantity} size={56} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-semibold leading-5">{line.name}</p>
                    <p className="mt-1 flex min-w-0 items-center gap-1.5 font-mono text-[11.5px] text-graphite-500">
                      <span data-cat={line.category} className="wb-cat-light shrink-0 rounded-[5px] px-1.5 font-sans text-[10.5px] font-medium leading-[18px]">{line.isCustom ? '定制' : CATEGORY_META[line.category].shortLabel}</span>
                      <span className="truncate">{line.model}</span>
                    </p>
                    {line.specs && <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-[17px] text-graphite-400">{line.specs}</p>}
                    <p className="mt-2 flex items-baseline justify-between gap-3 font-mono text-[12px] tabular-nums text-graphite-500 sm:hidden">
                      <span>{line.quantity}{line.unit} × {money.format(line.customerUnitPrice)}</span>
                      <Money value={subtotal} decimals className="text-[14px] font-semibold text-graphite-900" />
                    </p>
                  </div>
                </div>
                <span className="hidden text-right font-mono text-[13px] tabular-nums text-graphite-700 sm:block">{line.quantity} <span className="font-sans text-[12px] text-graphite-500">{line.unit}</span></span>
                <Money value={line.customerUnitPrice} decimals className="hidden justify-end text-[13px] text-graphite-700 sm:flex" />
                <Money value={subtotal} decimals className="hidden justify-end text-[14px] font-semibold sm:flex" />
              </li>;
            })}
            {!items.length && <li className="px-4 py-12 text-center text-sm text-graphite-500">报价暂未添加商品</li>}
          </ul>
        </section>

        {/* Totals */}
        <section aria-label="报价合计" className="mx-3 mb-3 mt-2 grid gap-4 rounded-[16px] bg-[#f6f7f9] p-4 sm:mx-9 sm:mb-9 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end sm:p-6">
          <div className="min-w-0 space-y-2 text-[12.5px] leading-relaxed text-graphite-500">
            <p className="flex items-start gap-1.5"><ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ok" /><span>{tenant.standardTerms}</span></p>
            <p className="text-graphite-400">计价口径：{tax.shortLabel}。最终以双方确认的正式报价单为准。</p>
          </div>
          <div className="text-left sm:text-right">
            <p className="text-[12px] text-graphite-500">报价总额（{tax.shortLabel}）</p>
            <Money value={metrics.finalTotal} decimals className="mt-0.5 text-[30px] font-semibold tracking-[-0.02em] text-graphite-900 sm:text-[34px]" />
            <p className="mt-1 text-[12px] font-medium text-graphite-700">人民币大写：{toChineseUppercaseAmount(metrics.finalTotal)}</p>
          </div>
        </section>
      </article>
      <p className="mx-auto mt-4 max-w-[920px] text-center text-[11px] text-graphite-400">{tenant.companyName} · {tenant.shortBrandName}</p>
    </div>

    <div className="hidden shrink-0 items-center justify-between gap-3 border-t border-black/[0.07] bg-white/95 px-6 py-3 backdrop-blur lg:flex">
      <div className="flex items-baseline gap-3">
        <span className="text-[12px] text-graphite-500">{tax.shortLabel} · 报价总额</span>
        <Money value={metrics.finalTotal} decimals className="text-[24px] font-semibold tracking-[-0.02em]" />
      </div>
      <button type="button" disabled={!items.length} className="btn-ink h-10 px-4" onClick={exportQuote}><FileSpreadsheet className="h-4 w-4" />导出客户报价单</button>
    </div>
  </div>;
}
