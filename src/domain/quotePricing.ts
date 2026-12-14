import { TAX_CONFIG, type QuoteLineItem, type TaxMode } from '../types/quote';

export const toCents = (value: number) => Math.round((value + Number.EPSILON) * 100);
export const lineSubtotal = (unitPrice: number, quantity: number) => toCents(unitPrice) * quantity / 100;

export function calcCustomerPrice(wholesalePrice: number, markupPercent: number) {
  return Math.round(wholesalePrice * (markupPercent / 100));
}

export function computeSmartWipeSuggestion(grossTotal: number) {
  const gross = toCents(grossTotal);
  if (gross < 20_000) return 0;
  const hundreds = gross % 10_000;
  const thousands = gross % 100_000;
  if (hundreds > 0) return (gross >= 1_000_000 && thousands <= 35_000 ? thousands : hundreds) / 100;
  if (thousands > 0 && gross >= 500_000) return (thousands <= 60_000 ? thousands : thousands - 50_000) / 100;
  return 0;
}

export function computeQuoteMetrics(items: QuoteLineItem[], taxMode: TaxMode, wipeDiscount: number, discountAmount = 0) {
  const totalQuantity = items.reduce((total, row) => total + row.quantity, 0);
  const cost = items.reduce((total, row) => total + toCents(row.wholesalePrice) * row.quantity, 0);
  const subtotal = items.reduce((total, row) => total + toCents(row.customerUnitPrice) * row.quantity, 0);
  const { rate: taxRate, ratePercent } = TAX_CONFIG[taxMode];
  const tax = Math.floor(subtotal / 100) * ratePercent + Math.round((subtotal % 100) * ratePercent / 100);
  const gross = subtotal + tax;
  const requestedDiscount = Math.max(0, toCents(discountAmount));
  const requestedWipe = Math.max(0, toCents(wipeDiscount));
  const discount = Math.min(gross, requestedDiscount);
  const wipe = Math.min(gross - discount, requestedWipe);
  const net = Math.max(0, subtotal - discount - wipe);
  return {
    totalQuantity,
    totalWholesaleCost: cost / 100,
    equipmentSubtotal: subtotal / 100,
    taxRate,
    taxAmount: tax / 100,
    grossTotalBeforeWipe: gross / 100,
    suggestedWipeAmount: computeSmartWipeSuggestion((gross - discount) / 100),
    discountAmount: discount / 100,
    wipeDiscount: wipe / 100,
    finalTotal: (gross - discount - wipe) / 100,
    netRevenueExTax: net / 100,
    estimatedProfit: (net - cost) / 100,
    profitMarginPercent: net > 0 ? Number(((net - cost) * 100 / net).toFixed(1)) : 0,
    adjustmentNeedsReview: requestedDiscount + requestedWipe > subtotal,
  };
}

export type QuoteSummaryMetrics = ReturnType<typeof computeQuoteMetrics>;
