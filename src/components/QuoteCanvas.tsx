import { MobileQuoteSettlement } from './MobileQuoteControls';
import { CustomerQuoteView } from './CustomerQuoteView';
import { lineSubtotal } from '../domain/quotePricing';
import { customerQuoteLine } from '../domain/quotePlanning';
import { CSSProperties, useEffect, useId, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertOctagon,
  ArrowRight,
  ChartColumn,
  Percent,
  Receipt,
  Sparkles,
  Tag,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Layers,
  SlidersHorizontal,
  FileSpreadsheet,
  Lock,
  LockOpen,
  MessageSquarePlus,
  Minus,
  PackagePlus,
  PencilLine,
  Plus,
  PlusCircle,
  Radar,
  RotateCcw,
  Scissors,
  Trash2,
} from 'lucide-react';
import { detectMissingRecommendations } from '../services/agentService';
import { getApiSessionSignal } from '../services/apiClient';
import { useAppConfigStore } from '../store/useAppConfigStore';
import { computeQuoteMetrics, useQuoteStore } from '../store/useQuoteStore';
import { useToastStore } from '../store/useToastStore';
import {
  CATEGORY_META,
  PRICING_PRESETS,
  QuoteLineItem,
  TAX_CONFIG,
  TaxMode,
} from '../types/quote';
import { AnimatedMoney, Money } from './ui/AnimatedNumber';
import type { ToolPanel } from './QuoteTools';
import { WorkbenchMenu } from './WorkbenchMenu';
import { ProductThumb } from './ui/ProductThumb';
import { ApertureMark } from './ui/ApertureMark';
import { resolveCatalogProduct } from '../services/productImages';
import { getAllCatalogProducts } from '../services/catalogService';
import type { ProductCategory } from '../types/quote';

function formatMoney(n: number): string {
  return n.toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function InlinePriceCell({
  row,
  onUpdatePrice,
  onToggleLock,
}: {
  row: QuoteLineItem;
  onUpdatePrice: (lineId: string, price: number) => void;
  onToggleLock: (lineId: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(row.customerUnitPrice));
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editing) {
      setDraft(String(row.customerUnitPrice));
    }
  }, [row.customerUnitPrice, editing]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  const commit = () => {
    const parsed = parseFloat(draft);
    if (!Number.isNaN(parsed) && parsed >= 0 && parsed !== row.customerUnitPrice) {
      onUpdatePrice(row.id, parsed);
    } else {
      setDraft(String(row.customerUnitPrice));
    }
    setEditing(false);
  };

  return (
    <div className="inline-flex items-center justify-end gap-1">
      <button
        type="button"
        onClick={() => onToggleLock(row.id)}
        className={`grid h-9 w-8 place-items-center rounded-lg transition-all duration-150 active:scale-95 xl:h-7 xl:w-7 ${
          row.isPriceLocked
            ? 'bg-steel/[0.12] text-steel ring-1 ring-inset ring-steel/25 hover:bg-steel/20'
            : 'text-graphite-400/70 hover:bg-paper-200/80 hover:text-graphite-700'
        }`}
        title={
          row.isPriceLocked
            ? '单行已锁价（全局调系数将自动跳过此行）· 点击解锁恢复跟随全局系数'
            : '点击锁定当前单价'
        }
      >
        {row.isPriceLocked ? <Lock className="h-3.5 w-3.5" /> : <LockOpen className="h-3.5 w-3.5" />}
      </button>

      {editing ? (
        <input
          ref={inputRef}
          type="number"
          step="1"
          min="0"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') {
              setDraft(String(row.customerUnitPrice));
              setEditing(false);
            }
          }}
          className="h-9 w-24 rounded-lg bg-white px-2.5 text-right xl:h-8 font-mono text-xs font-semibold tabular-nums text-graphite-900 shadow-sm ring-2 ring-steel focus:outline-none sm:text-[13px]"
        />
      ) : (
        <button
          type="button"
          onClick={() => setEditing(true)}
          className={`group/price inline-flex h-9 min-w-[92px] items-center justify-end xl:h-8 gap-1.5 rounded-lg px-2.5 font-mono text-xs font-semibold tabular-nums transition-all duration-150 active:scale-[0.98] sm:text-[13px] ${
            row.isPriceLocked
              ? 'bg-steel/[0.07] text-steel ring-1 ring-inset ring-steel/30 hover:bg-steel/[0.11]'
              : 'bg-paper-100/85 text-graphite-900 ring-1 ring-inset ring-black/[0.07] hover:bg-white hover:shadow-thumb'
          }`}
          title="点击直接手动改价（改价后自动锁定该行）"
        >
          <Money value={row.customerUnitPrice} decimals={!Number.isInteger(row.customerUnitPrice)} />
          <PencilLine className="h-3 w-3 shrink-0 opacity-35 transition-opacity group-hover/price:opacity-90" />
        </button>
      )}
    </div>
  );
}

function InlineRemarkChip({
  remark,
  onSave,
  editing,
  onEditingChange,
}: {
  remark?: string;
  onSave: (val: string) => void;
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
}) {
  const [draft, setDraft] = useState(remark || '');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editing) setDraft(remark || '');
  }, [remark, editing]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  const commit = () => {
    onSave(draft.trim());
    onEditingChange(false);
  };

  if (editing) {
    return (
      <div className="mt-1.5 flex items-center" onClick={(e) => e.stopPropagation()}>
        <input
          ref={inputRef}
          type="text"
          maxLength={60}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') {
              setDraft(remark || '');
              onEditingChange(false);
            }
          }}
          placeholder="行备注（如：含差旅费、一年维保）…"
          className="h-8 w-full max-w-[320px] rounded-lg bg-white px-2.5 text-[12px] text-graphite-900 shadow-sm ring-1 ring-graphite-900/30 focus:outline-none focus:ring-2 focus:ring-graphite-900"
        />
      </div>
    );
  }

  if (!remark) return null;

  return (
    <button
      type="button"
      onClick={() => onEditingChange(true)}
      className="mt-1 inline-flex max-w-full items-center gap-1 rounded-md bg-warn/[0.09] px-1.5 py-0.5 text-left text-[11px] font-medium text-warn ring-1 ring-inset ring-warn/20 transition-colors hover:bg-warn/[0.15]"
      title="点击修改此行备注（同步写入导出 Excel 备注列）"
    >
      <MessageSquarePlus className="h-3 w-3 shrink-0" />
      <span className="truncate">{remark}</span>
    </button>
  );
}

function QuantityStepper({ value, label, onChange, touch = false }: { value: number; label: string; onChange: (q: number) => void; touch?: boolean }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const btn = touch ? 'h-10 w-9 rounded-[8px]' : 'h-6 w-6 rounded-[6px]';
  const commit = () => {
    const parsed = parseInt(draft, 10);
    if (!Number.isNaN(parsed) && parsed >= 1 && parsed !== value) onChange(Math.min(99999, parsed));
    else setDraft(String(value));
  };
  return (
    <div className={`inline-flex shrink-0 items-center rounded-[10px] bg-paper-100 p-0.5 ring-1 ring-inset ring-black/[0.06] ${touch ? 'h-10' : 'h-7'}`}>
      <button type="button" onClick={() => onChange(value - 1)} className={`grid ${btn} place-items-center text-graphite-700 transition-all hover:bg-white hover:shadow-sm active:scale-95`} aria-label={`减少 ${label} 数量`}>
        <Minus className="h-3 w-3" />
      </button>
      <input
        type="text"
        inputMode="numeric"
        value={draft}
        onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, ''))}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
        style={touch && draft.length > 3 ? { width: '5.5ch' } : undefined}
        aria-label={`${label} 数量`}
        className={`${touch ? 'w-9 text-[13px]' : 'w-8 text-xs'} bg-transparent text-center font-mono font-semibold tabular-nums text-graphite-900 focus:outline-none`}
      />
      <button type="button" onClick={() => onChange(value + 1)} className={`grid ${btn} place-items-center text-graphite-700 transition-all hover:bg-white hover:shadow-sm active:scale-95`} aria-label={`增加 ${label} 数量`}>
        <Plus className="h-3 w-3" />
      </button>
    </div>
  );
}

export function QuoteCanvas({ openTools, openQuick, openAgent }: {
  openTools: (panel: ToolPanel) => void; openQuick: () => void; openAgent: () => void;
}) {
  const {
    quoteNo,
    version,
    status: quoteStatus,
    projectName,
    isPrivacyMode,
    customerComparison,
    setPrivacyMode,
    globalMarkupPercent,
    taxMode,
    wipeDiscount,
    discountAmount,
    items,
    setGlobalMarkupPercent,
    setTaxMode,
    applySmartWipe,
    undoWipe,
    updateItemQuantity,
    updateItemUnitPrice,
    toggleItemPriceLock,
    updateItemRemark,
    removeItem,
    applyMissingRecommendations,
    setCatalogDrawerOpen,
    setExportModalOpen,
  } = useQuoteStore();
  const { tenant, vendorName, isCatalogLoaded } = useAppConfigStore();
  const pushToast = useToastStore((s) => s.pushToast);

  const [markupInput, setMarkupInput] = useState(String(globalMarkupPercent));
  const [expandedRecommendation, setExpandedRecommendation] = useState<string>();
  const [remarkEditing, setRemarkEditing] = useState<string>();
  const pricingId = useId();
  useEffect(() => {
    setMarkupInput(String(globalMarkupPercent));
  }, [globalMarkupPercent]);

  const metrics = useMemo(
    () => computeQuoteMetrics(items, taxMode, wipeDiscount, discountAmount),
    [items, taxMode, wipeDiscount, discountAmount]
  );

  const missingRecs = useMemo(
    () => (isCatalogLoaded ? detectMissingRecommendations(items) : []),
    [items, isCatalogLoaded]
  );
  const lockedCount = useMemo(() => items.filter((r) => r.isPriceLocked).length, [items]);
  const catalogCount = useMemo(() => (isCatalogLoaded ? getAllCatalogProducts().length : 0), [isCatalogLoaded]);
  /** Share of the customer subtotal per category, for the composition bar. Display only. */
  const categoryMix = useMemo(() => {
    const totals = new Map<ProductCategory, number>();
    for (const row of items) {
      totals.set(row.category, (totals.get(row.category) ?? 0) + lineSubtotal(row.customerUnitPrice, row.quantity));
    }
    const sum = [...totals.values()].reduce((a, b) => a + b, 0);
    if (sum <= 0) return [];
    return [...totals.entries()]
      .map(([category, value]) => ({ category, share: value / sum }))
      .sort((a, b) => b.share - a.share);
  }, [items]);

  const redlinePercent = useQuoteStore((state) => state.marginFloor);
  const approverTitle = tenant.redlineApproverTitle || '负责人';

  const handlePriceEdit = (lineId: string, newPrice: number) => {
    updateItemUnitPrice(lineId, newPrice);
    pushToast('单行改价已生效并自动点亮 🔒 蓝锁保护', 'info');
  };

  const handleToggleLock = (lineId: string) => {
    const target = items.find((i) => i.id === lineId);
    toggleItemPriceLock(lineId);
    if (target) {
      pushToast(
        target.isPriceLocked
          ? `${target.model} 已解锁，恢复跟随全局系数 (${globalMarkupPercent}%)`
          : `${target.model} 单价已锁定，调节全局滑块将自动跳过`,
        'info'
      );
    }
  };

  const handleWipeClick = () => {
    const wiped = applySmartWipe();
    if (wiped > 0) {
      pushToast(`已执行商务优惠抹零：-¥${formatMoney(wiped)}`, 'success');
    }
  };

  const handleInternalExport = async () => {
    const signal = getApiSessionSignal();
    try {
      const { exportInternalAuditExcel } = await import('../utils/excelExporter');
      if (signal.aborted || useQuoteStore.getState().isPrivacyMode) return;
      const downloaded = await exportInternalAuditExcel({
        projectName,
        quoteNo,
        globalMarkupPercent,
        items,
        taxMode,
        wipeDiscount,
        discountAmount,
        tenant,
        vendorName,
        signal,
        canDownload: () => !useQuoteStore.getState().isPrivacyMode,
      });
      if (downloaded && !signal.aborted) pushToast('已导出内部成本与毛利核算底表 (.xlsx)', 'success');
    } catch {
      if (!signal.aborted) pushToast('内部底表导出失败，请重试', 'warning');
    }
  };

  const marginState =
    metrics.profitMarginPercent >= 15
      ? {
          color: '#15803D',
          badgeBg: 'bg-ok/10 text-ok ring-1 ring-inset ring-ok/25',
          label: '健康毛利',
          tone: 'ok',
        }
      : metrics.profitMarginPercent >= redlinePercent
      ? {
          color: '#C26A0A',
          badgeBg: 'bg-warn/10 text-warn ring-1 ring-inset ring-warn/25',
          label: '低利预警',
          tone: 'warn',
        }
      : {
          color: '#E5322D',
          badgeBg: 'bg-signal/10 text-signal ring-1 ring-inset ring-signal/30',
          label: '红线高危',
          tone: 'risk',
        };

  const clampedSliderVal = Math.min(160, Math.max(100, globalMarkupPercent));
  const sliderFillPct = ((clampedSliderVal - 100) / 60) * 100;

  const settlement = {
    total: metrics.finalTotal,
    count: items.length,
    canWipe: metrics.suggestedWipeAmount > 0,
    wipeDiscount,
    wipe: handleWipeClick,
    undoWipe,
    exportQuote: () => setExportModalOpen(true),
  };

  if (isPrivacyMode) return <motion.div className="flex h-full flex-col" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.24 }}>
    <div className="min-h-0 flex-1">
      <CustomerQuoteView quote={{ quoteNo, projectName, items: items.map(customerQuoteLine), taxMode }}
        metrics={{ finalTotal: metrics.finalTotal }} comparison={customerComparison} exit={() => setPrivacyMode(false)} exportQuote={settlement.exportQuote}
        productRefs={items.map(({ productId }) => ({ productId }))} />
    </div>
    <MobileQuoteSettlement {...settlement} />
  </motion.div>;

  return (
    <div className="wb-canvas blueprint-surface relative flex h-full flex-col text-graphite-900">
      <div className="wb-sheet flex min-h-0 flex-1 flex-col">
      <div className="wb-tools hidden lg:block">
        <div className="wb-control">
          <div className="wb-title">
            <h1>报价清单</h1>
            <span className="wb-stage" data-final={quoteStatus === 'final' || undefined}>{quoteStatus === 'final' ? '已定稿' : version ? `V${version}` : '草稿'}</span>
            <span title={quoteNo} className="wb-sub">{items.length} 项 · {metrics.totalQuantity} 件</span>
          </div>
          <div className="wb-actions">
            <button className="wb-tool" onClick={() => openTools('compare')}><ChartColumn />方案对比</button>
            {tenant.quickCapsules?.length > 0 && <button className="wb-tool" onClick={openQuick}><Layers />快捷配单</button>}
            <button className="wb-tool" onClick={() => openTools('budget')}><SlidersHorizontal />控预算</button>
            <button className="wb-add" onClick={() => setCatalogDrawerOpen(true)}><Plus />添加商品</button>
          </div>
        </div>
        <div className="wb-control wb-strategy">
          <span className="wb-strategy-label">报价策略</span>
          <WorkbenchMenu className="wb-chip" label="选择报价档位" trigger={<><Tag /><span>档位</span><b>{PRICING_PRESETS.find((p) => p.percent === globalMarkupPercent)?.label ?? '自定义'}</b><ChevronDown /></>}>
            <p className="wb-pop-title">报价档位</p>
            {PRICING_PRESETS.map((preset) => (
              <button key={preset.code} aria-pressed={globalMarkupPercent === preset.percent}
                onClick={() => setGlobalMarkupPercent(preset.percent)}>{preset.label} <span>{preset.percent}%</span></button>
            ))}
          </WorkbenchMenu>
          <WorkbenchMenu className="wb-chip" label="调整加价系数" trigger={<><Percent /><span>系数</span><b>{globalMarkupPercent}%</b><ChevronDown /></>}>
            <p className="wb-pop-title">全局加价系数</p>
            <label className="wb-markup-input">
              精确输入
              <span><input type="number" min={100} max={200} value={markupInput}
                onChange={(e) => setMarkupInput(e.target.value)}
                onBlur={() => {
                  const val = parseInt(markupInput, 10);
                  const next = Number.isNaN(val) ? globalMarkupPercent : Math.min(200, Math.max(100, val));
                  setGlobalMarkupPercent(next);
                  setMarkupInput(String(next));
                }}
                onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                aria-label="全局加价系数百分比输入" />%</span>
            </label>
            <input type="range" min={100} max={160} step={1} value={clampedSliderVal}
              onChange={(e) => setGlobalMarkupPercent(Number(e.target.value))}
              style={{ '--fill': `${sliderFillPct}%` } as CSSProperties}
              className="aperture-slider mt-3 w-full" aria-label="全局加价系数滑块" />
            <div className="wb-scale"><span>100%</span><span>130%</span><span>160%</span></div>
            {lockedCount > 0 && <p className="wb-pop-note"><Lock size={12} />已锁价 {lockedCount} 项，不参与调价</p>}
          </WorkbenchMenu>
          <WorkbenchMenu className="wb-chip" label="切换税率" trigger={<><Receipt /><span>税率</span><b>{taxMode === 'none' ? '不含税' : TAX_CONFIG[taxMode].shortLabel}</b><ChevronDown /></>}>
            <p className="wb-pop-title">开票口径</p>
            {(Object.keys(TAX_CONFIG) as TaxMode[]).map((key) => (
              <button key={key} aria-pressed={key === taxMode} onClick={() => setTaxMode(key)}>{TAX_CONFIG[key].label}</button>
            ))}
          </WorkbenchMenu>
          {lockedCount > 0 && <span className="wb-locked"><Lock size={13} />{lockedCount} 项锁价</span>}
          {categoryMix.length > 0 && <div className="wb-mix" aria-label="品类金额构成">
            <div className="wb-mix-bar" aria-hidden="true">
              {categoryMix.map((entry) => <i key={entry.category} data-cat={entry.category} style={{ flexGrow: entry.share }} />)}
            </div>
            <div className="wb-mix-legend">
              {categoryMix.map((entry) => <span key={entry.category} data-cat={entry.category}>{CATEGORY_META[entry.category].shortLabel} {Math.round(entry.share * 100)}%</span>)}
            </div>
          </div>}
        </div>
      </div>

      <div aria-label="报价商品列表" tabIndex={0} className="canvas-scroll min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 pb-6 pt-3 lg:px-5 lg:pt-4 2xl:px-7">
        {missingRecs.length > 0 && (
          <details className="wb-alert hidden lg:block">
            <summary><CircleAlert size={18} /><span className="truncate">{missingRecs.map((rec) => rec.title).join(' · ')}</span>
              <span className="ml-auto shrink-0">查看详情</span><ChevronRight size={16} /></summary>
            {missingRecs.map((rec) => (
              <div key={rec.id} className="flex items-center justify-between gap-4 px-4 pb-3">
                <div><p>{rec.reason}</p>
                  {rec.items.map((it) => <span className="mr-3 inline-flex items-center gap-1" key={it.productId}>
                    <ProductThumb {...it} category={resolveCatalogProduct(it)?.category ?? 'service'} size={26} />
                    {it.name} × {it.quantity}{it.unit}
                  </span>)}
                </div>
                <button className="wb-btn shrink-0" onClick={() => {
                  applyMissingRecommendations(rec.items);
                  pushToast(`已补齐 ${rec.items.length} 项推荐配件`, 'success');
                }}>一键补齐</button>
              </div>
            ))}
          </details>
        )}
        <AnimatePresence>
          {missingRecs.map((rec) => (
            <motion.div
              key={rec.id}
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, height: 0 }}
              className="lg:hidden relative flex flex-col justify-between gap-3 overflow-hidden rounded-xl2 bg-white py-3 pl-4 pr-3.5 shadow-card ring-1 ring-inset ring-warn/25 sm:flex-row sm:items-center"
            >
              <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-warn-soft" />
              <div className="flex items-start gap-3">
                <div className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-warn/10 text-warn ring-1 ring-inset ring-warn/20">
                  <Radar className="h-3.5 w-3.5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[13px] font-semibold text-graphite-900">
                    <span>{rec.title}</span>
                    <button
                      type="button"
                      aria-expanded={expandedRecommendation === rec.id}
                      aria-controls={`${pricingId}-recommendation-${rec.id}`}
                      onClick={() => setExpandedRecommendation((current) => current === rec.id ? undefined : rec.id)}
                      className="rounded-md px-1.5 py-0.5 text-xs font-medium text-graphite-700 sm:hidden"
                    >
                      {expandedRecommendation === rec.id ? '收起' : '详情'}
                    </button>
                  </div>
                  <div
                    id={`${pricingId}-recommendation-${rec.id}`}
                    className={`mt-1.5 flex-wrap gap-1.5 ${expandedRecommendation === rec.id ? 'flex' : 'hidden'} sm:flex`}
                  >
                    <p className="w-full text-xs leading-relaxed text-graphite-500">{rec.reason}</p>
                    {rec.items.map((it) => (
                      <span
                        key={it.productId}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-paper-100 py-0.5 pl-0.5 pr-2 text-xs tabular-nums text-graphite-700 ring-1 ring-inset ring-black/[0.05]"
                      >
                        <ProductThumb productId={it.productId} model={it.model} name={it.name} unit={it.unit} category={resolveCatalogProduct(it)?.category ?? 'service'} size={26} />
                        <span>{it.name} <span className="font-mono">×{it.quantity}</span>{it.unit}</span>
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  applyMissingRecommendations(rec.items);
                  pushToast(`已补齐 ${rec.items.length} 项推荐配件`, 'success');
                }}
                className="btn-ink h-8 shrink-0"
              >
                <PlusCircle className="h-3.5 w-3.5 text-warn-soft" />
                <span>一键补齐推荐配件</span>
              </button>
            </motion.div>
          ))}
        </AnimatePresence>

        {items.length === 0 ? (
          <div className="wb-empty">
            <div className="wb-empty-mark" aria-hidden="true">
              <span /><span />
              <ApertureMark size={40} live className="text-graphite-900" />
            </div>
            <h2>开始一份新报价</h2>
            <p>三种方式快速生成报价清单，底价、毛利与税额自动核算，导出即为客户正式报价单。</p>
            <div className="wb-empty-grid">
              <button type="button" onClick={openAgent} data-tone="ai">
                <span className="wb-empty-icon"><Sparkles /></span>
                <strong>AI 智能配单</strong>
                <span>描述现场点位、数量与预算，或粘贴询价单，自动生成设备清单</span>
                <em>推荐<ArrowRight size={13} /></em>
              </button>
              {tenant.quickCapsules?.length > 0 && <button type="button" onClick={openQuick}>
                <span className="wb-empty-icon"><Layers /></span>
                <strong>快捷配单</strong>
                <span>{tenant.quickCapsules.length} 条高频场景指令，一键套用常见方案</span>
                <em>选择场景<ArrowRight size={13} /></em>
              </button>}
              <button type="button" onClick={() => setCatalogDrawerOpen(true)}>
                <span className="wb-empty-icon"><PackagePlus /></span>
                <strong>产品选型库</strong>
                <span>{catalogCount > 0 ? `${catalogCount} 款企业在售产品，` : ''}按品类、型号挑选并加入报价</span>
                <em>打开选型库<ArrowRight size={13} /></em>
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* ── Desktop drafting sheet (xl+) · thumb lives inside the model column ── */}
            <div className="wb-table hidden lg:block">
              <table className="w-full table-fixed border-collapse text-left">
                <colgroup>
                  <col className="w-11" />
                  <col />
                  <col className="w-[84px]" />
                  <col className="w-[72px]" />
                  <col className="w-[138px]" />
                  <col className="w-[126px]" />
                  <col className="w-[100px]" />
                  <col className="w-[76px]" />
                </colgroup>
                <thead>
                  <tr className="text-[11px] font-medium text-graphite-500">
                    {['序号', '商品名称及型号', '成本价', '系数', '客户单价', '数量', '小计', ''].map((label, i) => (
                      <th
                        key={i}
                        scope="col"
                        className={`sticky top-0 z-10 whitespace-nowrap border-b border-black/[0.07] bg-paper-50/95 py-2.5 backdrop-blur ${
                          i === 0 ? 'pl-3.5 pr-1 text-center' : i === 1 ? 'px-2.5' : i === 5 ? 'px-2 text-center' : i === 7 ? 'pr-3 text-right' : 'px-2 text-right'
                        }`}
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05]">
                  {items.map((row, idx) => {
                    const rowSubtotal = lineSubtotal(row.customerUnitPrice, row.quantity);
                    return (
                      <motion.tr
                        layout="position"
                        key={row.id}
                        className={`group transition-colors duration-150 ${
                          row.isPriceLocked ? 'bg-steel/[0.03] hover:bg-steel/[0.055]' : 'hover:bg-paper-50'
                        }`}
                      >
                        <td className="py-2 pl-3.5 pr-1 text-center align-middle font-mono text-[11px] tabular-nums text-graphite-400">
                          {String(idx + 1).padStart(2, '0')}
                        </td>
                        <td className="px-2.5 py-2 align-middle">
                          <div className="flex items-center gap-3">
                            <ProductThumb productId={row.productId} model={row.model} name={row.name} category={row.category} specs={row.specs} unit={row.unit} isCustom={row.isCustom} quantity={row.quantity} size={48} />
                            <div className="min-w-0 flex-1">
                              <div className="flex min-w-0 items-center gap-1">
                                <span className="truncate font-medium" title={row.name}>{row.name}</span>
                                {row.isPriceLocked && <Lock className="h-3 w-3 shrink-0" aria-label="单行锁价" />}
                              </div>
                              <div className="wb-model" title={`${row.model} · ${row.specs}`}>
                                <span className="wb-cat" data-cat={row.category}>{row.isCustom ? '自定义' : CATEGORY_META[row.category].shortLabel}</span>
                                <span className="truncate">{row.model || '—'}</span>
                              </div>
                              <InlineRemarkChip
                                remark={row.remark}
                                onSave={(val) => updateItemRemark(row.id, val)}
                                editing={remarkEditing === row.id}
                                onEditingChange={(on) => setRemarkEditing(on ? row.id : undefined)}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="px-2 py-2 text-right align-middle font-mono text-xs tabular-nums text-graphite-500">
                          <Money value={row.wholesalePrice} decimals={!Number.isInteger(row.wholesalePrice)} />
                        </td>
                        <td className="px-2 py-2 text-right align-middle font-mono text-xs tabular-nums">
                          <span className={`inline-block rounded-md px-1.5 py-0.5 ${
                            row.isPriceLocked ? 'bg-steel/10 font-semibold text-steel' : row.rowMarkupPercent < 109 ? 'font-semibold text-signal' : 'text-graphite-500'
                          }`}>
                            {Number(row.rowMarkupPercent.toFixed(1))}%
                          </span>
                        </td>
                        <td className="px-2 py-2 text-right align-middle">
                          <InlinePriceCell row={row} onUpdatePrice={handlePriceEdit} onToggleLock={handleToggleLock} />
                        </td>
                        <td className="px-2 py-2 align-middle">
                          <div className="flex items-center justify-center gap-1">
                            <QuantityStepper value={row.quantity} label={row.name} onChange={(q) => updateItemQuantity(row.id, q)} />
                            <span className="w-4 text-[11px] text-graphite-400">{row.unit}</span>
                          </div>
                        </td>
                        <td className="px-2 py-2 text-right align-middle">
                          <Money value={rowSubtotal} decimals={!Number.isInteger(rowSubtotal)} className="text-[13.5px] font-semibold text-graphite-900" />
                        </td>
                        <td className="py-2 pl-1 pr-3 text-right align-middle">
                          <div className="inline-flex items-center gap-0.5 opacity-50 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                            <button type="button" onClick={() => setRemarkEditing(row.id)} className="grid h-7 w-7 place-items-center rounded-lg text-graphite-400 transition-colors hover:bg-paper-100 hover:text-graphite-900" title="行备注（写入导出 Excel 备注列）" aria-label={`为 ${row.name} 添加备注`}>
                              <MessageSquarePlus className="h-3.5 w-3.5" />
                            </button>
                            <button type="button" onClick={() => removeItem(row.id)} className="grid h-7 w-7 place-items-center rounded-lg text-graphite-400 transition-colors hover:bg-signal/10 hover:text-signal" title="删除此项" aria-label={`删除 ${row.name}`}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </motion.tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* ── Compact cards (< xl) · thumb + identity on one line, pricing on the next ── */}
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:hidden">
              {items.map((row, idx) => {
                const cat = CATEGORY_META[row.category];
                const rowSubtotal = lineSubtotal(row.customerUnitPrice, row.quantity);
                return (
                  <li
                    key={row.id}
                    className={`min-w-0 rounded-[14px] bg-white p-2.5 shadow-card ${row.isPriceLocked ? 'ring-1 ring-inset ring-steel/35' : ''}`}
                  >
                    <div className="flex items-start gap-2.5">
                      <ProductThumb productId={row.productId} model={row.model} name={row.name} category={row.category} specs={row.specs} unit={row.unit} isCustom={row.isCustom} quantity={row.quantity} size={48} />
                      <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="shrink-0 font-mono text-[10px] tabular-nums text-graphite-400">{String(idx + 1).padStart(2, '0')}</span>
                          <span className={`shrink-0 rounded-[5px] border px-1 py-px text-[10px] font-medium leading-[14px] ${cat.badgeClass}`}>{cat.shortLabel}</span>
                          <span className="min-w-0 truncate font-mono text-[12px] font-semibold text-graphite-900">{row.model}</span>
                          {row.isPriceLocked && (
                            <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-steel/10 px-1.5 py-px text-[10px] font-medium text-steel">
                              <Lock className="h-2.5 w-2.5" />锁价
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 truncate text-[13px] font-medium leading-5 text-graphite-900">{row.name}</div>
                        {!isPrivacyMode && (
                          <div className="font-mono text-[10.5px] leading-4 tabular-nums text-graphite-400">
                            底价 ¥{row.wholesalePrice.toLocaleString('zh-CN')} · <span className={row.isPriceLocked ? 'text-steel' : row.rowMarkupPercent < 109 ? 'text-signal' : ''}>系数 {row.rowMarkupPercent.toFixed(1)}%</span>
                          </div>
                        )}
                      </div>
                      <div className="-mt-1 flex shrink-0">
                        <button type="button" onClick={() => setRemarkEditing(row.id)} className="grid h-10 w-9 place-items-center rounded-lg text-graphite-400 active:bg-paper-100" aria-label={`为 ${row.name} 添加备注`}>
                          <MessageSquarePlus className="h-4 w-4" />
                        </button>
                        <button type="button" onClick={() => removeItem(row.id)} className="grid h-10 w-9 place-items-center rounded-lg text-graphite-400 active:bg-signal/10 active:text-signal" aria-label={`删除 ${row.name}`}>
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                    <InlineRemarkChip
                      remark={row.remark}
                      onSave={(val) => updateItemRemark(row.id, val)}
                      editing={remarkEditing === row.id}
                      onEditingChange={(on) => setRemarkEditing(on ? row.id : undefined)}
                    />
                    <div className="mobile-line-prices mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-black/[0.05] pt-2">
                      <InlinePriceCell row={row} onUpdatePrice={handlePriceEdit} onToggleLock={handleToggleLock} />
                      <QuantityStepper value={row.quantity} label={row.name} onChange={(q) => updateItemQuantity(row.id, q)} touch />
                      <Money value={rowSubtotal} decimals={!Number.isInteger(rowSubtotal)} className="ml-auto justify-end text-[14px] font-semibold text-graphite-900" />
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
      </div>

      <MobileQuoteSettlement {...settlement} internal={{
        margin: metrics.profitMarginPercent, cost: metrics.totalWholesaleCost, profit: metrics.estimatedProfit,
        floor: redlinePercent, approver: approverTitle, badge: marginState.badgeBg, label: marginState.label,
        needsReview: metrics.adjustmentNeedsReview, discount: metrics.discountAmount, exportInternal: handleInternalExport,
      }} />

      <footer className="wb-dock hidden lg:block">
        {metrics.adjustmentNeedsReview && <p role="alert" className="wb-notice" data-tone="warn"><CircleAlert size={15} />明细变更后，优惠与抹零已超过未税小计。原金额已保留，请重新确认。</p>}
        {/* Margin Redline Critical Alert */}
        <AnimatePresence>
          {!isPrivacyMode && items.length > 0 && metrics.profitMarginPercent < redlinePercent && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <p role="alert" className="wb-notice" data-tone="risk">
                <AlertOctagon size={15} className="animate-pulse" />
                触及利润红线：当前综合毛利率 {metrics.profitMarginPercent}%，低于 {redlinePercent}%，建议核对或报{approverTitle}特批。
              </p>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="wb-totals">
          <div className="wb-kpis">
            <div className="wb-kpi">
              <span>批发成本</span>
              <Money value={metrics.totalWholesaleCost} decimals />
            </div>
            <div className="wb-kpi">
              <span>预计毛利</span>
              <Money value={metrics.estimatedProfit} decimals />
            </div>
            <WorkbenchMenu label="查看核算明细" className="wb-up wb-margin-menu" trigger={
              <span className="wb-kpi wb-margin" data-tone={items.length ? marginState.tone : 'idle'}>
                <span>毛利率<ChevronDown size={12} /></span>
                <b>{metrics.profitMarginPercent}%</b>
                <span className="wb-meter" aria-hidden="true">
                  <i style={{ width: `${Math.max(0, Math.min(100, (metrics.profitMarginPercent / 40) * 100))}%` }} />
                  <em style={{ left: `${Math.min(100, (redlinePercent / 40) * 100)}%` }} />
                </span>
              </span>
            }>
              <p className="wb-pop-title">利润核算明细</p>
              <dl className="wb-ledger">
                <div><dt>商品明细</dt><dd>{items.length} 项 · {metrics.totalQuantity} 件</dd></div>
                <div><dt>批发总成本</dt><dd>¥{formatMoney(metrics.totalWholesaleCost)}</dd></div>
                <div><dt>税额</dt><dd>¥{formatMoney(metrics.taxAmount)}</dd></div>
                {metrics.discountAmount > 0 && <div><dt>整单优惠</dt><dd>−¥{formatMoney(metrics.discountAmount)}</dd></div>}
                {wipeDiscount > 0 && <div><dt>抹零</dt><dd>−¥{formatMoney(wipeDiscount)}</dd></div>}
                <div><dt>预计毛利</dt><dd>¥{formatMoney(metrics.estimatedProfit)}</dd></div>
              </dl>
              <p className="wb-pop-note" data-tone={marginState.tone}>{marginState.label} · 企业红线 {redlinePercent}%</p>
            </WorkbenchMenu>
          </div>
          <div className="wb-sum">
            {wipeDiscount > 0 ? (
              <button className="wb-wipe" onClick={undoWipe} title={`撤销抹零 ¥${formatMoney(wipeDiscount)}`}><RotateCcw size={14} />撤销抹零</button>
            ) : settlement.canWipe && (
              <button className="wb-wipe" onClick={handleWipeClick} title={`抹除零头 ¥${metrics.suggestedWipeAmount}`}><Scissors size={14} />一键抹零</button>
            )}
            <div className="wb-total">
              <span>{TAX_CONFIG[taxMode].shortLabel}{metrics.discountAmount > 0 ? ` · 已优惠 ¥${formatMoney(metrics.discountAmount)}` : ''} · 报价合计</span>
              <AnimatedMoney value={metrics.finalTotal} className="wb-grand" />
            </div>
            <div className="wb-export">
              <button disabled={!items.length} onClick={settlement.exportQuote}><FileSpreadsheet size={16} />导出报价单</button>
              <WorkbenchMenu className="wb-up" label="其他导出选项" trigger={<ChevronDown size={16} />}>
                <button disabled={!items.length} onClick={handleInternalExport}><FileSpreadsheet size={16} />导出内部底表</button>
              </WorkbenchMenu>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
