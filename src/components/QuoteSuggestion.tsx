import { useMemo, useState } from 'react';
import { createStore } from 'zustand/vanilla';
import { useShallow } from 'zustand/react/shallow';
import { priceQuote } from '../domain/quotePlanning';
import { detectMissingRecommendations } from '../services/agentService';
import { resolveCatalogProduct } from '../services/productImages';
import { useAppConfigStore } from '../store/useAppConfigStore';
import { getQuoteDocument, quoteStateCreator, useQuoteStore } from '../store/useQuoteStore';
import { ProductThumb } from './ui/ProductThumb';

const money = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY', minimumFractionDigits: 0 });

/** Price a preview using the same catalog and actions as the live quote. */
export function QuoteSuggestion() {
  const quote = useQuoteStore(useShallow(getQuoteDocument));
  const loaded = useAppConfigStore((state) => state.isCatalogLoaded);
  const [expanded, setExpanded] = useState(false);
  const preview = useMemo(() => {
    const groups = loaded ? detectMissingRecommendations(quote.items) : [];
    const pending = groups.flatMap((group) => group.items);
    const current = priceQuote(quote).finalTotal;
    if (!pending.length) return { current };
    const staged = createStore(quoteStateCreator);
    staged.setState(quote);
    staged.getState().applyMissingRecommendations(pending);
    const result = staged.getState();
    return { current, groups, pending, next: priceQuote(result).finalTotal, rows: result.items };
  }, [quote, loaded]);

  return (
    <section className="wb-suggestion" aria-label="清单核对">
      <div>当前报价 <span>{money.format(preview.current)}</span></div>
      {preview.pending && preview.next !== undefined && <>
        <div>补齐后报价 <span>{money.format(preview.next)}</span></div>
        <div>报价变化 <span>{preview.next > preview.current ? '+' : ''}{money.format(preview.next - preview.current)}</span></div>
        <h3>建议补配 · {preview.pending.length} 项</h3>
        {preview.pending.map((item) => {
          const row = preview.rows?.find((line) => line.productId === item.productId);
          return <div className="wb-addition" key={item.productId}>
            <ProductThumb {...item} category={resolveCatalogProduct(item)?.category ?? 'service'} size={32} />
            <span className="min-w-0 flex-1" title={item.model}>{item.name}
              {expanded && row && <small className="block">{item.model} · 单价 {money.format(row.customerUnitPrice)}</small>}
            </span>
            <span className="shrink-0">× {item.quantity}</span>
          </div>;
        })}
        {expanded && preview.groups?.map((group) => <p key={group.id}>{group.reason}</p>)}
        <footer>
          <button onClick={() => { if (preview.pending) useQuoteStore.getState().applyMissingRecommendations(preview.pending); }}>一键补齐</button>
          <button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? '收起差异' : '查看差异'}</button>
        </footer>
      </>}
    </section>
  );
}
