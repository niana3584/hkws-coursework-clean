import type { QuoteDocument } from '../types/quote';
import { createQuoteIdentity, getQuoteDocument, useQuoteStore } from '../store/useQuoteStore';
import { apiRequest } from './apiClient';

export type QuoteSummary = Pick<QuoteDocument, 'id' | 'quoteNo' | 'projectName' | 'customerName' | 'status' | 'favorite' | 'updatedAt' | 'version'>;
const pointer = 'horizon-quote-active-id';
const cleanSnapshots = new Map<string, string>();
const pending = new Map<string, Promise<QuoteDocument>>();

function signature(doc: QuoteDocument) {
  return JSON.stringify({ ...getQuoteDocument(doc), version: 0, createdAt: '', updatedAt: '' });
}

export function markQuoteClean(doc: QuoteDocument) {
  cleanSnapshots.set(doc.id, signature(doc));
}

export function isQuoteDirty(doc: QuoteDocument) {
  return cleanSnapshots.get(doc.id) !== signature(doc);
}

export function lastQuoteId() {
  try { return localStorage.getItem(pointer); } catch { return null; }
}

function remember(id: string) {
  try { localStorage.setItem(pointer, id); } catch { /* Session remains usable without browser storage. */ }
}

export const listQuoteDrafts = () => apiRequest<QuoteSummary[]>('/api/quotes');
export const fetchQuoteDraft = (id: string) => apiRequest<QuoteDocument>(`/api/quotes/${encodeURIComponent(id)}`);

export async function saveComparisonBaseline(source: QuoteDocument) {
  const identity = createQuoteIdentity(source.projectName.slice(0, 193) + '（基准）', useQuoteStore.getState().quoteNoPrefix, source.creator, source.marginFloor);
  const doc = { ...source, ...identity, customerName: source.customerName,
    discountAmount: source.discountAmount, targetBudget: source.targetBudget };
  return apiRequest<QuoteDocument>(`/api/quotes/${doc.id}`, { method: 'PUT', body: JSON.stringify(doc) });
}

export function openSavedQuote(doc: QuoteDocument) {
  markQuoteClean(doc);
  useQuoteStore.getState().loadDocument(doc);
  remember(doc.id);
}

export async function saveActiveQuote(): Promise<QuoteDocument> {
  const doc = getQuoteDocument(useQuoteStore.getState());
  const saving = pending.get(doc.id);
  if (saving) {
    const saved = await saving;
    const current = getQuoteDocument(useQuoteStore.getState());
    if (current.id === doc.id && isQuoteDirty(current)) return saveActiveQuote();
    return saved;
  }
  const request = apiRequest<QuoteDocument>(`/api/quotes/${doc.id}`, { method: 'PUT', body: JSON.stringify(doc) })
    .then((saved) => {
      // The server schema reorders line fields. Mark the acknowledged request
      // snapshot clean, never the live store (it may contain newer edits).
      markQuoteClean(doc);
      if (useQuoteStore.getState().id === saved.id) {
        useQuoteStore.setState({ version: saved.version, createdAt: saved.createdAt, updatedAt: saved.updatedAt });
        remember(saved.id);
      }
      return saved;
    }).finally(() => pending.delete(doc.id));
  pending.set(doc.id, request);
  return request;
}
