import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Minus, PackagePlus, Plus, Search, X } from 'lucide-react';
import { getAllCatalogProducts } from '../services/catalogService';
import { useAppConfigStore } from '../store/useAppConfigStore';
import { calcCustomerPrice, useQuoteStore } from '../store/useQuoteStore';
import { useToastStore } from '../store/useToastStore';
import { CATEGORY_META, ProductCategory, ProductItem } from '../types/quote';
import { Money } from './ui/AnimatedNumber';
import { ProductThumb } from './ui/ProductThumb';

const FILTER_TABS: Array<{ id: ProductCategory | 'all'; label: string }> = [
  { id: 'all', label: '全部产品' },
  { id: 'barrier', label: '车辆道闸' },
  { id: 'cctv', label: '视频监控' },
  { id: 'access', label: '门禁通道' },
  { id: 'service', label: '辅材与维保' },
];

function CatalogSpecs({ specs }: { specs: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const [overflow, setOverflow] = useState(false);
  useEffect(() => {
    const paragraph = ref.current;
    if (!paragraph || expanded) return;
    const measure = () => setOverflow(paragraph.scrollHeight > paragraph.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(paragraph);
    return () => observer.disconnect();
  }, [specs, expanded]);
  const toggle = expanded || overflow;
  return (
    <div className="relative mt-0.5">
      <p
        id={id}
        ref={ref}
        role={toggle ? 'button' : undefined}
        tabIndex={toggle ? 0 : undefined}
        aria-expanded={toggle ? expanded : undefined}
        title={toggle ? (expanded ? '收起参数' : '展开完整参数') : undefined}
        onClick={(event) => { if (!toggle) return; event.stopPropagation(); setExpanded(!expanded); }}
        onKeyDown={(event) => { if (toggle && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); event.stopPropagation(); setExpanded(!expanded); } }}
        className={`text-[11px] leading-[16px] text-graphite-500 ${expanded ? '' : 'line-clamp-2'} ${toggle ? 'cursor-pointer' : ''}`}
      >
        {specs}
        {expanded && <span className="ml-1 font-medium text-graphite-700">收起</span>}
      </p>
      {overflow && !expanded && (
        <span aria-hidden className="pointer-events-none absolute bottom-0 right-0 bg-gradient-to-l from-white from-60% to-transparent pl-6 text-[11px] font-medium leading-[16px] text-graphite-700">展开</span>
      )}
    </div>
  );
}

export function CatalogDrawer() {
  const {
    isCatalogDrawerOpen,
    setCatalogDrawerOpen,
    items,
    isPrivacyMode,
    globalMarkupPercent,
    addOrIncrementProduct,
    addBatchProducts,
  } = useQuoteStore();
  const { tenant, isCatalogLoaded } = useAppConfigStore();
  const pushToast = useToastStore((s) => s.pushToast);

  const [category, setCategory] = useState<ProductCategory | 'all'>('all');
  const [keyword, setKeyword] = useState('');
  const [selectedMap, setSelectedMap] = useState<Record<string, number>>({});

  const allProducts = useMemo(
    () => (isCatalogLoaded ? getAllCatalogProducts() : []),
    [isCatalogLoaded, isCatalogDrawerOpen]
  );

  const filteredProducts = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return allProducts.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.model.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.specs.toLowerCase().includes(q) ||
        item.keywords.some((k) => k.toLowerCase().includes(q))
      );
    });
  }, [allProducts, category, keyword]);

  const existingQtyMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const line of items) {
      map[line.productId] = line.quantity;
    }
    return map;
  }, [items]);

  const toggleSelect = (prod: ProductItem) => {
    setSelectedMap((prev) => {
      const next = { ...prev };
      if (next[prod.id]) {
        delete next[prod.id];
      } else {
        next[prod.id] = 1;
      }
      return next;
    });
  };

  const changeSelectedQty = (prodId: string, delta: number) => {
    setSelectedMap((prev) => {
      const cur = prev[prodId] || 1;
      const nextQty = Math.max(1, cur + delta);
      return { ...prev, [prodId]: nextQty };
    });
  };

  const selectedEntries = Object.entries(selectedMap);

  const handleConfirmBatchAdd = () => {
    if (selectedEntries.length === 0) return;
    const batch: Array<{ product: ProductItem; quantity: number }> = [];
    for (const [pid, qty] of selectedEntries) {
      const found = allProducts.find((p) => p.id === pid);
      if (found) batch.push({ product: found, quantity: qty });
    }
    addBatchProducts(batch, false);
    setSelectedMap({});
    setCatalogDrawerOpen(false);
    pushToast(`已将 ${batch.length} 款设备/服务加入报价单`, 'success');
  };

  const handleQuickAddOne = (prod: ProductItem) => {
    addOrIncrementProduct(prod, 1);
    pushToast(`已添加 1 ${prod.unit} ${prod.model}`, 'success');
  };

  return (
    <AnimatePresence>
      {isCatalogDrawerOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setCatalogDrawerOpen(false)}
            className="fixed inset-0 z-50 bg-ink-950/55 backdrop-blur-[3px]"
          />

          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 400, damping: 38 }}
            className="fixed bottom-0 right-0 top-0 z-50 flex w-full max-w-xl flex-col overflow-hidden bg-paper-100 shadow-float sm:rounded-l-[20px] lg:max-w-[880px]"
          >
            {/* Dark Optical Header */}
            <div className="grain flex items-center justify-between border-b border-white/[0.07] bg-ink-900 px-4 py-3 text-fog-50 lg:px-5 lg:py-4">
              <div>
                <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.01em]">
                  <PackagePlus className="h-4 w-4 text-signal" />
                  <span>{tenant.catalogDrawerTitle}</span>
                </h2>
                <p className="mt-0.5 hidden text-[11px] text-fog-400 sm:block">
                  {tenant.companyName} · 勾选多款批量配单，或点右侧「+1」快速追加
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCatalogDrawerOpen(false)}
                className="btn-ghost-ink h-10 w-10 rounded-full text-fog-400"
                aria-label="关闭选品库"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Search & Filter Bar */}
            <div className="space-y-2.5 border-b border-black/[0.06] bg-white/95 px-3 py-2.5 backdrop-blur-md lg:px-4 lg:py-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-graphite-400" />
                <input
                  type="text"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="搜索产品型号、名称或规格关键词…"
                  className="field-paper pl-9 pr-8 text-xs sm:text-[13px]"
                />
                {keyword && (
                  <button
                    type="button"
                    onClick={() => setKeyword('')}
                    className="absolute right-2.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full text-graphite-400 hover:bg-paper-200 hover:text-graphite-900"
                    aria-label="清空搜索"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
                {FILTER_TABS.map((tab) => {
                  const active = category === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setCategory(tab.id)}
                      className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-all duration-150 ${
                        active
                          ? 'bg-graphite-900 text-white shadow-sm'
                          : 'bg-paper-100 text-graphite-500 ring-1 ring-inset ring-black/[0.05] hover:bg-paper-200/80 hover:text-graphite-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Product Cards */}
            <div className="canvas-scroll flex-1 overflow-y-auto overscroll-contain p-3 lg:p-4">
              {filteredProducts.length === 0 ? (
                <div className="py-16 text-center text-xs text-graphite-500">
                  未找到匹配的型号或设备，请尝试其他关键词
                </div>
              ) : (
                <ul className="grid grid-cols-1 gap-2 lg:grid-cols-2">
                {filteredProducts.map((prod) => {
                  const isChecked = Boolean(selectedMap[prod.id]);
                  const selQty = selectedMap[prod.id] || 1;
                  const inQuoteQty = existingQtyMap[prod.id] || 0;
                  const estCustomerPrice = calcCustomerPrice(prod.wholesalePrice, globalMarkupPercent);
                  const meta = CATEGORY_META[prod.category];

                  return (
                    <li
                      key={prod.id}
                      onClick={() => toggleSelect(prod)}
                      className={`relative flex min-w-0 cursor-pointer gap-3 rounded-[14px] bg-white p-2.5 transition-[box-shadow] duration-150 ${
                        isChecked ? 'shadow-card-hover ring-2 ring-graphite-900' : 'shadow-card hover:shadow-card-hover'
                      }`}
                    >
                      <span className="hidden lg:block"><ProductThumb productId={prod.id} model={prod.model} name={prod.name} category={prod.category} image={prod.image} specs={prod.specs} unit={prod.unit} size={56} /></span>
                      <span className="lg:hidden"><ProductThumb productId={prod.id} model={prod.model} name={prod.name} category={prod.category} image={prod.image} specs={prod.specs} unit={prod.unit} size={50} /></span>

                      <div className="flex min-w-0 flex-1 flex-col">
                        <div className="flex min-w-0 items-center gap-1.5 pr-6">
                          <span className={`shrink-0 rounded-[5px] border px-1 py-px text-[10px] font-medium leading-[14px] ${meta.badgeClass}`}>{meta.shortLabel}</span>
                          <span className="min-w-0 truncate font-mono text-[12px] font-semibold text-graphite-900" title={prod.model}>{prod.model}</span>
                        </div>
                        <div className="mt-0.5 truncate text-[13px] font-medium leading-5 text-graphite-900">{prod.name}</div>
                        <CatalogSpecs specs={prod.specs} />

                        <div className="mt-auto flex items-end justify-between gap-2 pt-2" onClick={(e) => e.stopPropagation()}>
                          <div className="min-w-0 leading-tight">
                            <div className="text-[13.5px] font-semibold text-graphite-900">
                              <Money value={estCustomerPrice} />
                              <span className="ml-0.5 text-[11px] font-normal text-graphite-400">/{prod.unit}</span>
                            </div>
                            <div className="flex items-center gap-1.5 font-mono text-[10px] tabular-nums text-graphite-400">
                              {!isPrivacyMode && <span>底价 ¥{prod.wholesalePrice.toLocaleString('zh-CN')}</span>}
                              {inQuoteQty > 0 && <span className="rounded-full bg-ok/10 px-1.5 font-sans font-medium text-ok">已在单 ×{inQuoteQty}</span>}
                            </div>
                          </div>

                          {isChecked ? (
                            <div className="inline-flex h-9 shrink-0 items-center rounded-[10px] bg-paper-100 p-0.5 ring-1 ring-inset ring-graphite-900/20">
                              <button type="button" onClick={() => changeSelectedQty(prod.id, -1)} className="grid h-8 w-8 place-items-center rounded-[8px] text-graphite-900 hover:bg-white" aria-label="减少勾选数量">
                                <Minus className="h-3 w-3" />
                              </button>
                              <span className="min-w-[28px] text-center font-mono text-[13px] font-semibold tabular-nums text-graphite-900">{selQty}</span>
                              <button type="button" onClick={() => changeSelectedQty(prod.id, 1)} className="grid h-8 w-8 place-items-center rounded-[8px] text-graphite-900 hover:bg-white" aria-label="增加勾选数量">
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleQuickAddOne(prod)}
                              className="inline-flex h-9 shrink-0 items-center gap-0.5 rounded-[10px] bg-paper-100 px-3 text-[12px] font-medium text-graphite-900 ring-1 ring-inset ring-black/[0.07] transition-colors hover:bg-graphite-900 hover:text-white active:scale-95"
                              aria-label={`直接添加 1${prod.unit} ${prod.model}`}
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>1{prod.unit}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <span
                        aria-hidden
                        className={`absolute right-2.5 top-2.5 grid h-[18px] w-[18px] place-items-center rounded-[6px] transition-colors ${
                          isChecked ? 'bg-graphite-900 text-white' : 'bg-white ring-1 ring-inset ring-black/[0.16]'
                        }`}
                      >
                        {isChecked && <Check className="h-3 w-3" strokeWidth={2.6} />}
                      </span>
                    </li>
                  );
                })}
                </ul>
              )}
            </div>

            {/* Frosted Footer Bar */}
            <div className="flex items-center justify-between gap-3 border-t border-black/[0.06] bg-white/95 px-3 pt-2.5 pb-[max(10px,env(safe-area-inset-bottom))] backdrop-blur-xl lg:px-4 lg:py-3">
              <div className="text-xs text-graphite-500">
                已勾选{' '}
                <span className="font-mono font-bold tabular-nums text-graphite-900">
                  {selectedEntries.length}
                </span>{' '}
                款<span className="hidden min-[380px]:inline">产品</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCatalogDrawerOpen(false)}
                  className="btn-paper h-9 px-3.5 max-[379px]:px-2"
                >
                  取消
                </button>
                <button
                  type="button"
                  disabled={selectedEntries.length === 0}
                  onClick={handleConfirmBatchAdd}
                  className="btn-ink h-9 px-4 max-[379px]:px-2"
                >
                  一键加入报价单 ({selectedEntries.length})
                </button>
              </div>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
