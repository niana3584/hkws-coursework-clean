import { computeQuoteMetrics, toCents } from './quotePricing';
import type { QuoteDocument, QuoteLineItem } from '../types/quote';

export function priceQuote(quote: QuoteDocument) {
  const metrics = computeQuoteMetrics(quote.items, quote.taxMode, quote.wipeDiscount, quote.discountAmount);
  const reviewReasons = [
    ...(metrics.adjustmentNeedsReview ? ['优惠与抹零超过未税小计'] : []),
    ...(quote.items.length && quoteMarginPercent(metrics) < quote.marginFloor ? ['触及报价利润限制'] : []),
  ];
  return { ...metrics, reviewReasons };
}

export function quoteMarginPercent(metrics: ReturnType<typeof computeQuoteMetrics>) {
  return metrics.netRevenueExTax > 0 ? toCents(metrics.estimatedProfit) * 100 / toCents(metrics.netRevenueExTax) : 0;
}

// Use the existing scope and a separate commercial concession. No automatic substitutions.
export function previewTargetBudget(quote: QuoteDocument, target: number) {
  const current = priceQuote(quote);
  const reduction = Math.max(0, toCents(current.finalTotal) - toCents(target)) / 100;
  const discountAmount = (toCents(quote.discountAmount) + toCents(reduction)) / 100;
  const proposed = priceQuote({ ...quote, discountAmount });
  const marginBlocked = quoteMarginPercent(proposed) < quote.marginFloor;
  return {
    current, proposed, reduction, discountAmount, marginBlocked,
    executable: quote.items.length > 0 && reduction > 0 && !marginBlocked && !proposed.adjustmentNeedsReview,
  };
}

export function compareQuotes(baseline: QuoteDocument, current: QuoteDocument, customerView = false) {
  const before = new Map(baseline.items.map((line) => [line.productId, line]));
  const after = new Map(current.items.map((line) => [line.productId, line]));
  const changes = [...new Set([...before.keys(), ...after.keys()])].flatMap((id) => {
    const left = before.get(id);
    const right = after.get(id);
    if (left?.quantity === right?.quantity && left?.customerUnitPrice === right?.customerUnitPrice) return [];
    const row = (right ?? left)!;
    return [{ name: row.name, model: row.model, service: row.category === 'service', before: left?.quantity ?? 0, after: right?.quantity ?? 0,
      priceBefore: left?.customerUnitPrice ?? null, priceAfter: right?.customerUnitPrice ?? null }];
  });
  const oldMetrics = priceQuote(baseline);
  const newMetrics = priceQuote(current);
  return {
    beforeTotal: oldMetrics.finalTotal, afterTotal: newMetrics.finalTotal,
    priceDifference: (toCents(newMetrics.finalTotal) - toCents(oldMetrics.finalTotal)) / 100, changes,
    ...(customerView ? {} : { profitBefore: oldMetrics.estimatedProfit, profitAfter: newMetrics.estimatedProfit,
      marginBefore: oldMetrics.profitMarginPercent, marginAfter: newMetrics.profitMarginPercent }),
  };
}

export function customerQuoteLine({ category, model, name, specs, unit, quantity, customerUnitPrice, isCustom }: QuoteLineItem) {
  return { category, model, name, specs, unit, quantity, customerUnitPrice, isCustom };
}

export type PublicQuoteComparison = Pick<ReturnType<typeof compareQuotes>, 'beforeTotal' | 'afterTotal' | 'priceDifference' | 'changes'>;
