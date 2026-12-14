import { createPortal } from 'react-dom';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { FolderOpen, Plus, Save, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { compareQuotes, priceQuote, previewTargetBudget } from '../domain/quotePlanning';
import { ApiClientError } from '../services/apiClient';
import { fetchQuoteDraft, isQuoteDirty, lastQuoteId, listQuoteDrafts, markQuoteClean, saveActiveQuote, saveComparisonBaseline, openSavedQuote, type QuoteSummary } from '../services/quoteDraftService';
import { getQuoteDocument, useQuoteStore } from '../store/useQuoteStore';
import { CATEGORY_META, type ProductCategory, type QuoteDocument } from '../types/quote';

const money = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' });

export type ToolPanel = 'overview' | 'history' | 'budget' | 'compare' | null;

export function QuoteTools({ panel, setPanel, onSaveLabel }: {
  panel: ToolPanel;
  setPanel: (panel: ToolPanel) => void;
  onSaveLabel: (label: string) => void;
}) {
  const quote = useQuoteStore(useShallow(getQuoteDocument));
  const privacy = useQuoteStore((state) => state.isPrivacyMode);
  const [ready, setReady] = useState(false);
  const open = panel !== null;
  const dialogRef = useRef<HTMLElement>(null);
  const [savingId, setSavingId] = useState('');
  const [failedId, setFailedId] = useState('');
  const [feedback, setFeedback] = useState('');
  const [conflictedId, setConflictedId] = useState('');
  const [history, setHistory] = useState<QuoteSummary[]>([]);
  const [baseline, setBaseline] = useState<QuoteDocument>();
  const [savingBaseline, setSavingBaseline] = useState(false);
  const [budget, setBudget] = useState('');
  const [reviewTarget, setReviewTarget] = useState<number>();
  const [customOpen, setCustomOpen] = useState(false);
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  useEffect(() => {
    let active = true;
    const initial = getQuoteDocument(useQuoteStore.getState());
    markQuoteClean(initial);
    const last = lastQuoteId();
    if (!last) {
      setReady(true);
      return;
    }
    void fetchQuoteDraft(last).then((saved) => {
      const current = getQuoteDocument(useQuoteStore.getState());
      if (active && current.id === initial.id && !isQuoteDirty(current)) {
        openSavedQuote(saved);
        setFeedback('已恢复上次报价');
      }
    }).catch((error: unknown) => {
      if (active && (!(error instanceof ApiClientError) || error.status !== 404)) setFeedback('暂时无法恢复上次报价，请从历史记录重试');
    }).finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  const save = async () => {
    setFeedback('正在保存…');
    const id = useQuoteStore.getState().id;
    setSavingId(id);
    setFailedId('');
    try {
      await saveActiveQuote();
      setConflictedId('');
      setFeedback('已保存');
      if (open && !useQuoteStore.getState().isPrivacyMode) void refresh();
    } catch (error) {
      setFailedId(id);
      if (error instanceof ApiClientError && error.code === 'QUOTE_VERSION_CONFLICT') setConflictedId(id);
      setFeedback(error instanceof ApiClientError ? error.message : '保存失败，请重试');
    } finally {
      setSavingId((current) => current === id ? '' : current);
    }
  };

  useEffect(() => {
    if (!ready || !quote.projectName || !isQuoteDirty(quote) || conflictedId === quote.id) return;
    const timer = setTimeout(() => { void save(); }, 700);
    return () => clearTimeout(timer);
    // The debounce follows the document and uses the current store at dispatch time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quote, ready, conflictedId, open]);

  useEffect(() => {
    if (privacy) {
      setPanel(null);
      setHistory([]);
      setCustomOpen(false);
    }
  }, [privacy, setPanel]);

  useEffect(() => {
    let active = true;
    setBaseline(undefined);
    if (quote.comparisonBaseId) void fetchQuoteDraft(quote.comparisonBaseId).then((saved) => { if (active) setBaseline(saved); })
      .catch(() => { if (active) setFeedback('对比基准读取失败'); });
    return () => { active = false; };
  }, [quote.id, quote.comparisonBaseId]);

  const captureBaseline = async () => {
    setSavingBaseline(true);
    try {
      const saved = await saveComparisonBaseline(quote);
      if (useQuoteStore.getState().id !== quote.id) return;
      useQuoteStore.getState().patchDocument({ comparisonBaseId: saved.id });
      setFeedback('已保存对比基准');
      void refresh();
    } catch {
      setFeedback('对比基准保存失败，请重试');
    } finally {
      setSavingBaseline(false);
    }
  };

  const refresh = async () => {
    try {
      const drafts = await listQuoteDrafts();
      if (!useQuoteStore.getState().isPrivacyMode) setHistory(drafts);
    }
    catch { setFeedback('历史列表读取失败，请重试'); }
  };

  const label = !ready ? '读取中…' : savingId === quote.id ? '保存中…'
    : conflictedId === quote.id ? '版本冲突' : failedId === quote.id ? '保存失败'
    : !quote.version || isQuoteDirty(quote) ? '未保存' : '已保存';
  useEffect(() => onSaveLabel(label), [label, onSaveLabel]);

  useEffect(() => {
    if (!panel || privacy) return;
    const trigger = document.activeElement;
    const section = dialogRef.current?.querySelector<HTMLElement>(`[data-section="${panel}"]`);
    section?.focus({ preventScroll: true });
    const align = () => {
      if (section && dialogRef.current && document.activeElement === section) {
        dialogRef.current.scrollTop = section.offsetTop - 60;
      }
    };
    align();
    void refresh().then(align);
    return () => { if (trigger instanceof HTMLElement) trigger.focus({ preventScroll: true }); };
  }, [panel, privacy]);

  const openDocument = async (id: string, mode: 'open' | 'copy' | 'compare') => {
    try {
      if (mode !== 'compare' && isQuoteDirty(getQuoteDocument(useQuoteStore.getState())) &&
          !window.confirm('当前报价有未保存修改，确认离开？你也可以先保存或另存副本。')) return;
      const saved = await fetchQuoteDraft(id);
      if (useQuoteStore.getState().isPrivacyMode) return;
      if (mode === 'compare') {
        const snapshot = await saveComparisonBaseline(saved);
        useQuoteStore.getState().patchDocument({ comparisonBaseId: snapshot.id });
        setFeedback('已保存对比基准');
        void refresh();
      }
      else if (mode === 'copy') { useQuoteStore.getState().copyDocument(saved); await save(); }
      else { openSavedQuote(saved); setConflictedId(''); setFeedback('已打开历史报价'); }
    } catch (error) { setFeedback(error instanceof ApiClientError ? error.message : '报价读取失败'); }
  };

  const preview = reviewTarget == null ? undefined : previewTargetBudget(quote, reviewTarget);
  const comparison = baseline ? compareQuotes(baseline, quote) : undefined;
  const fields = 'field-paper';

  const submitCustom = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    if (quote.items.length >= 200) { setFeedback('单份报价最多 200 行'); return; }
    const text = (name: string) => String(values.get(name) ?? '').trim();
    if (!text('name') || !text('unit')) return;
    useQuoteStore.getState().addCustomProduct({
      name: text('name'), model: text('model'), unit: text('unit'), category: text('category') as ProductCategory,
      quantity: Number(text('quantity')), wholesalePrice: Number(text('cost')), customerUnitPrice: Number(text('price')),
    });
    setCustomOpen(false);
    setFeedback('已加入本单自定义商品');
  };

  if (privacy) return null;
  return (
    <>
      <button type="button" className="btn-paper h-8 shrink-0 gap-1.5 whitespace-nowrap px-2.5 lg:h-9" onClick={() => { setPanel('overview'); }} aria-label="报价工具">
        <FolderOpen className="h-4 w-4" /> 报价工具
      </button>
      {feedback && !open && <span role="status" className="sr-only text-xs text-graphite-700 lg:not-sr-only">{feedback}</span>}
      {open && createPortal(<div className="fixed inset-0 z-[60] flex items-end justify-center bg-ink-950/65 sm:items-center sm:p-4" onClick={() => setPanel(null)}>
        <section ref={dialogRef} role="dialog" aria-modal="true" aria-label="报价工具" className="relative max-h-[90dvh] w-full max-w-2xl overflow-auto rounded-t-xl bg-white text-graphite-900 shadow-float sm:rounded-xl" onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => { if (event.key === 'Escape') setPanel(null); }}>
          <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-white px-4 py-3">
            <h2 className="text-base font-semibold">报价工具</h2>
            <button type="button" onClick={() => setPanel(null)} aria-label="关闭报价工具" className="btn-paper h-8 px-2"><X className="h-4 w-4" /></button>
          </div>
          <div className="space-y-5 p-4 text-sm">
            <section data-section="overview" tabIndex={-1} className="scroll-mt-16 outline-none space-y-2" aria-label="报价资料">
              <div className="grid gap-2 sm:grid-cols-2">
                <label>客户名称<input className={fields} value={quote.customerName} maxLength={200} onChange={(e) => useQuoteStore.getState().patchDocument({ customerName: e.target.value })} /></label>
                <label>报价状态<select className={fields} value={quote.status} onChange={(e) => useQuoteStore.getState().patchDocument({ status: e.target.value === 'final' ? 'final' : 'draft' })}><option value="draft">草稿</option><option value="final">已定稿</option></select></label>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-ink h-9 px-3" onClick={() => void save()}><Save className="h-4 w-4" /> 保存报价</button>
                <button type="button" className="btn-paper h-9 px-3" onClick={() => { useQuoteStore.getState().copyDocument(quote); void save(); }}>另存副本</button>
                <button type="button" className="btn-paper h-9 px-3" aria-pressed={quote.favorite} onClick={() => useQuoteStore.getState().patchDocument({ favorite: !quote.favorite })}>{quote.favorite ? '取消收藏' : '收藏为常用'}</button>
                <button type="button" className="btn-paper h-9 px-3" aria-expanded={customOpen} onClick={() => setCustomOpen(!customOpen)}><Plus className="h-4 w-4" /> 自定义商品</button>
              </div>
              <p role="status" className="text-graphite-700">{feedback || '编辑后自动保存到企业报价历史'}</p>
            </section>

            {customOpen && <form aria-label="自定义商品表单" onSubmit={submitCustom} className="grid grid-cols-2 gap-2 rounded-xl bg-paper-100 p-3">
              <label>商品名称<input required name="name" maxLength={200} className={fields} /></label>
              <label>型号<input name="model" maxLength={80} className={fields} /></label>
              <label>分类<select name="category" className={fields}>{Object.entries(CATEGORY_META).map(([id, c]) => <option key={id} value={id}>{c.label}</option>)}</select></label>
              <label>单位<input name="unit" required maxLength={30} className={fields} /></label>
              <label>数量<input required name="quantity" type="number" min={1} max={99999} defaultValue={1} className={fields} /></label>
              <label>单位成本<input required name="cost" type="number" min={0} max={1000000} step="0.01" className={fields} /></label>
              <label>报价单价<input required name="price" type="number" min={0} max={1000000} step="0.01" className={fields} /></label>
              <div className="flex items-end"><button className="btn-ink h-9 px-3">添加到当前报价</button></div>
            </form>}

            <section data-section="budget" tabIndex={-1} className="scroll-mt-16 outline-none space-y-2 border-t pt-3">
              <h3 className="font-semibold">目标预算与让价</h3>
              <p>当前报价 {money.format(priceQuote(quote).finalTotal)} · 整单优惠 {money.format(quote.discountAmount)}</p>
              <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); setReviewTarget(Number(budget)); }}>
                <label>客户目标总价<input type="number" required min="0" max="1000000000" step="0.01" className={fields} value={budget} onChange={(e) => { setBudget(e.target.value); setReviewTarget(undefined); }} /></label>
                <button className="btn-paper h-10 px-3">试算</button>
              </form>
              {preview && <div className="space-y-2 rounded-xl bg-paper-100 p-3" aria-label="预算试算结果">
                <p>目标 {money.format(reviewTarget!)} · 需让价 {money.format(preview.reduction)}</p>
                <p>调整后毛利 {money.format(preview.proposed.estimatedProfit)} · 毛利率 {preview.proposed.profitMarginPercent}%</p>
                <p>{preview.executable ? '可执行，保留现有商品和服务' : preview.reduction === 0 ? '当前报价已在预算内，无需让价' : preview.marginBlocked ? '触及企业利润限制' : '当前报价无可执行的整单让价方案'}</p>
                <button className="btn-ink h-8 px-3" type="button" disabled={!preview.executable} onClick={() => {
                  useQuoteStore.getState().patchDocument({ discountAmount: preview.discountAmount, targetBudget: reviewTarget! });
                  setReviewTarget(undefined);
                }}>应用优惠</button>
                <button type="button" className="btn-paper ml-2 h-8 px-3" onClick={() => setReviewTarget(undefined)}>取消试算</button>
              </div>}
              {quote.discountAmount > 0 && <button type="button" className="btn-paper h-8 px-3" onClick={() => useQuoteStore.getState().patchDocument({ discountAmount: 0, targetBudget: null })}>取消整单优惠</button>}
            </section>

            <section data-section="history" tabIndex={-1} className="scroll-mt-16 outline-none space-y-2 border-t pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">历史报价</h3><label><input type="checkbox" checked={favoritesOnly} onChange={(e) => setFavoritesOnly(e.target.checked)} /> 仅常用</label></div>
              {history.filter((entry) => !favoritesOnly || entry.favorite).map((entry) => <div key={entry.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-2">
                <div className="min-w-0 break-words"><strong>{entry.projectName}</strong><span className="ml-2 text-xs text-graphite-700">{entry.quoteNo} · v{entry.version}{entry.favorite ? ' · 常用' : ''}</span></div>
                <div className="flex gap-1">
                  <button type="button" className="btn-paper h-7 px-2" onClick={() => void openDocument(entry.id, 'open')}>打开</button>
                  <button type="button" className="btn-paper h-7 px-2" onClick={() => void openDocument(entry.id, 'copy')}>复制</button>
                  <button type="button" className="btn-paper h-7 px-2" onClick={() => void openDocument(entry.id, 'compare')}>设为基准</button>
                </div>
              </div>)}
            </section>

            <section data-section="compare" tabIndex={-1} className="scroll-mt-16 outline-none space-y-2 border-t pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">方案对比</h3><button type="button" className="btn-paper h-8 px-3" disabled={savingBaseline} onClick={() => void captureBaseline()}>将当前方案设为基准</button></div>
              {comparison && <div className="space-y-2 rounded-xl bg-paper-100 p-3">
                <p>{money.format(comparison.beforeTotal)} → {money.format(comparison.afterTotal)} · 差额 {money.format(comparison.priceDifference)}</p>
                {comparison.profitBefore != null && <p>毛利 {money.format(comparison.profitBefore)} → {money.format(comparison.profitAfter!)} · {comparison.marginBefore}% → {comparison.marginAfter}%</p>}
                {comparison.changes.map((row, index) => <p key={index}>{row.service ? '服务 · ' : ''}{row.name} {row.model} · {row.before} → {row.after}{row.priceBefore !== row.priceAfter && ` · 单价 ${row.priceBefore == null ? '—' : money.format(row.priceBefore)} → ${row.priceAfter == null ? '—' : money.format(row.priceAfter)}`}</p>)}
                <button type="button" className="btn-paper h-8 px-3" onClick={() => {
                  if (!baseline) return;
                  const { beforeTotal, afterTotal, priceDifference, changes } = compareQuotes(baseline, quote, true);
                  useQuoteStore.setState({ customerComparison: { beforeTotal, afterTotal, priceDifference, changes } });
                  useQuoteStore.getState().setPrivacyMode(true);
                }}>查看客户版对比</button>
              </div>}
            </section>
          </div>
        </section>
      </div>, document.body)}
    </>
  );
}
