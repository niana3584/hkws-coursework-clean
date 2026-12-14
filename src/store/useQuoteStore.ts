import { create, type StateCreator } from 'zustand';
import { calcCustomerPrice, computeQuoteMetrics, toCents } from '../domain/quotePricing';
import type { PublicQuoteComparison } from '../domain/quotePlanning';
export { calcCustomerPrice, computeQuoteMetrics, computeSmartWipeSuggestion } from '../domain/quotePricing';
import { getProductById } from '../services/catalogService';
import {
  ChatMessage,
  LeftWorkspaceTab,
  MissingRecommendationItem,
  MobileTab,
  ProductItem,
  QuoteDocument,
  QuoteLineItem,
  TaxMode,
  TenantPublicConfig,
} from '../types/quote';

function generateQuoteNo(prefix = 'XSY-QT'): string {
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-2026${rand}`;
}

function createLineFromProduct(
  product: ProductItem,
  quantity: number,
  markupPercent: number
): QuoteLineItem {
  return {
    id: `line-${product.id}`,
    productId: product.id,
    category: product.category,
    model: product.model,
    name: product.name,
    specs: product.specs,
    unit: product.unit,
    wholesalePrice: product.wholesalePrice,
    quantity,
    customerUnitPrice: calcCustomerPrice(product.wholesalePrice, markupPercent),
    rowMarkupPercent: markupPercent,
    isPriceLocked: false,
  };
}

const DEFAULT_MARKUP = 115;

function formatNowTime(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

type CustomLine = Pick<QuoteLineItem, 'name' | 'model' | 'category' | 'unit' | 'quantity' | 'wholesalePrice' | 'customerUnitPrice'>;

export function createQuoteIdentity(projectName: string, prefix: string, creator: string, marginFloor: number) {
  const now = new Date().toISOString();
  return {
    id: newQuoteId(), quoteNo: generateQuoteNo(prefix), projectName, customerName: '',
    creator, createdAt: now, updatedAt: now, status: 'draft' as const, version: 0, favorite: false,
    businessType: 'security' as const, taxBasis: 'add-on' as const, discountAmount: 0,
    marginFloor, targetBudget: null, comparisonBaseId: undefined,
  };
}

// randomUUID is unavailable on some plain-HTTP LAN preview origins.
function newQuoteId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function getQuoteDocument(state: QuoteDocument): QuoteDocument {
  const { id, quoteNo, projectName, customerName, businessType, creator, createdAt, updatedAt,
    status, version, favorite, comparisonBaseId, items, globalMarkupPercent, taxMode, taxBasis, discountAmount,
    wipeDiscount, marginFloor, targetBudget } = state;
  return { id, quoteNo, projectName, customerName, businessType, creator, createdAt, updatedAt,
    status, version, favorite, comparisonBaseId, items, globalMarkupPercent, taxMode, taxBasis, discountAmount,
    wipeDiscount, marginFloor, targetBudget };
}

interface QuoteState extends QuoteDocument {
  quoteNoPrefix: string;
  isPrivacyMode: boolean;
  customerComparison?: PublicQuoteComparison;
  isHydrated: boolean;

  leftTab: LeftWorkspaceTab;
  mobileTab: MobileTab;
  isCatalogDrawerOpen: boolean;
  isExportModalOpen: boolean;

  messages: ChatMessage[];
  isAgentThinking: boolean;
  thinkingLabel: string;

  hydrateWorkspace: (params: {
    tenant: TenantPublicConfig;
    catalogItems: ProductItem[];
    initialPreloadItems: Array<{ productId: string; quantity: number }>;
  }) => void;
  clearWorkspaceOnLogout: () => void;

  loadDocument: (doc: QuoteDocument) => void;
  copyDocument: (doc: QuoteDocument) => void;
  patchDocument: (patch: Partial<Pick<QuoteDocument, 'customerName' | 'favorite' | 'status' | 'discountAmount' | 'targetBudget' | 'comparisonBaseId'>>) => void;
  addCustomProduct: (line: CustomLine) => void;
  setProjectName: (name: string) => void;
  togglePrivacyMode: () => void;
  setPrivacyMode: (val: boolean) => void;
  resetBlankQuote: () => void;

  setGlobalMarkupPercent: (percent: number) => void;
  setTaxMode: (mode: TaxMode) => void;
  applySmartWipe: () => number;
  undoWipe: () => void;

  addOrIncrementProduct: (product: ProductItem, quantity?: number) => void;
  upsertProductWithMode: (
    product: ProductItem,
    quantity: number,
    mode: 'add' | 'set'
  ) => void;
  addBatchProducts: (
    entries: Array<{ product: ProductItem; quantity: number }>,
    replaceAll?: boolean
  ) => void;
  applyMissingRecommendations: (recItems: MissingRecommendationItem[]) => void;
  updateItemQuantity: (lineId: string, quantity: number) => void;
  updateItemUnitPrice: (lineId: string, newPrice: number) => void;
  toggleItemPriceLock: (lineId: string) => void;
  updateItemRemark: (lineId: string, remark: string) => void;
  removeItem: (lineId: string) => void;
  removeItemsByProductIds: (productIds: string[]) => void;

  setLeftTab: (tab: LeftWorkspaceTab) => void;
  setMobileTab: (tab: MobileTab) => void;
  setCatalogDrawerOpen: (open: boolean) => void;
  setExportModalOpen: (open: boolean) => void;

  appendMessage: (msg: ChatMessage) => void;
  updateMessageContent: (id: string, patch: Partial<ChatMessage>) => void;
  setAgentThinking: (thinking: boolean, label?: string) => void;
}

export const quoteStateCreator: StateCreator<QuoteState> = (set, get) => ({
  ...createQuoteIdentity('工程报价方案', 'XSY-QT', '', 8),
  quoteNoPrefix: 'XSY-QT',
  isPrivacyMode: false,
  globalMarkupPercent: DEFAULT_MARKUP,
  taxMode: 'none',
  wipeDiscount: 0,
  items: [],
  isHydrated: false,

  leftTab: 'agent',
  mobileTab: 'quote',
  isCatalogDrawerOpen: false,
  isExportModalOpen: false,

  messages: [],
  isAgentThinking: false,
  thinkingLabel: '正在连接企业商品目录与大模型引擎...',

  hydrateWorkspace: ({ tenant, catalogItems, initialPreloadItems }) => {
    const state = get();
    if (state.isHydrated && state.items.length > 0) return;

    const productMap = new Map(catalogItems.map((p) => [p.id, p]));
    const preloadedRows: QuoteLineItem[] = [];
    for (const spec of initialPreloadItems) {
      const prod = productMap.get(spec.productId);
      if (prod && spec.quantity > 0) {
        preloadedRows.push(createLineFromProduct(prod, spec.quantity, DEFAULT_MARKUP));
      }
    }

    const totalUnits = preloadedRows.reduce((s, r) => s + r.quantity, 0);
    const prefix = tenant.quoteNoPrefix || 'HQ-QT';

    set({
      quoteNoPrefix: prefix,
      ...createQuoteIdentity(tenant.defaultProjectName || '工程报价方案', prefix, tenant.defaultSalesName, tenant.marginRedlinePercent || 20),
      globalMarkupPercent: DEFAULT_MARKUP,
      taxMode: 'none',
      wipeDiscount: 0,
      items: preloadedRows,
      isHydrated: true,
      messages: [
        {
          id: 'msg-welcome-1',
          role: 'assistant',
          content: tenant.welcomeMessage,
          timestamp: formatNowTime(),
          actionSummary:
            preloadedRows.length > 0
              ? [
                  `已载入 ${preloadedRows.length} 项核心示例设备（共 ${totalUnits} 件）`,
                  `当前全局系数：${DEFAULT_MARKUP}%（工程项目标准档）`,
                ]
              : ['知识库已连接就绪'],
        },
      ],
    });
  },

  clearWorkspaceOnLogout: () =>
    set({
      ...createQuoteIdentity('', 'XSY-QT', '', 8),
      quoteNo: '',
      isPrivacyMode: false,
      customerComparison: undefined,
      items: [],
      messages: [],
      wipeDiscount: 0,
      isAgentThinking: false,
      isHydrated: false,
      isCatalogDrawerOpen: false,
      isExportModalOpen: false,
    }),

  loadDocument: (doc) => set({ ...getQuoteDocument(doc), messages: [], leftTab: 'agent', mobileTab: 'quote' }),
  copyDocument: (doc) => set((state) => ({
    ...doc,
    ...createQuoteIdentity(doc.projectName + '（副本）', state.quoteNoPrefix, state.creator, doc.marginFloor),
    customerName: doc.customerName,
    discountAmount: doc.discountAmount,
    targetBudget: doc.targetBudget,
    messages: [],
    mobileTab: 'quote',
  })),
  patchDocument: (patch) => set(patch),
  addCustomProduct: (line) => set((state) => {
    const id = 'custom-' + newQuoteId();
    return { items: [...state.items, {
      ...line, id, productId: id, isCustom: true, specs: '', isPriceLocked: true,
      rowMarkupPercent: line.wholesalePrice ? Number((line.customerUnitPrice / line.wholesalePrice * 100).toFixed(1)) : state.globalMarkupPercent,
    }] };
  }),

  setProjectName: (name) =>
    set({ projectName: name.trim().slice(0, 200) || '未命名工程项目' }),

  togglePrivacyMode: () =>
    get().setPrivacyMode(!get().isPrivacyMode),

  setPrivacyMode: (val) => set(val ? { isPrivacyMode: true, mobileTab: 'quote', isCatalogDrawerOpen: false } : { isPrivacyMode: false, customerComparison: undefined }),

  resetBlankQuote: () =>
    set((state) => ({
      ...createQuoteIdentity('新建工程报价方案', state.quoteNoPrefix, state.creator, state.marginFloor),
      messages: [],
      items: [],
      wipeDiscount: 0,
      globalMarkupPercent: DEFAULT_MARKUP,
      taxMode: 'none',
    })),

  setGlobalMarkupPercent: (percent) =>
    set((state) => {
      const clamped = Math.max(100, Math.min(200, Math.round(percent)));
      const updatedItems = state.items.map((row) => {
        if (row.isPriceLocked) return row;
        return {
          ...row,
          rowMarkupPercent: clamped,
          customerUnitPrice: calcCustomerPrice(row.wholesalePrice, clamped),
        };
      });
      return {
        globalMarkupPercent: clamped,
        items: updatedItems,

      };
    }),

  setTaxMode: (mode) => set({ taxMode: mode }),

  applySmartWipe: () => {
    const state = get();
    const metrics = computeQuoteMetrics(state.items, state.taxMode, 0, state.discountAmount);
    const wipe = metrics.suggestedWipeAmount;
    set({ wipeDiscount: wipe });
    return wipe;
  },

  undoWipe: () => set({ wipeDiscount: 0 }),

  addOrIncrementProduct: (product, quantity = 1) =>
    set((state) => {
      const existingIndex = state.items.findIndex((i) => i.productId === product.id);
      if (existingIndex >= 0) {
        const next = [...state.items];
        const target = next[existingIndex];
        next[existingIndex] = {
          ...target,
          quantity: target.quantity + quantity,
        };
        return { items: next };
      }
      return {
        items: [
          ...state.items,
          createLineFromProduct(product, quantity, state.globalMarkupPercent),
        ],

      };
    }),

  upsertProductWithMode: (product, quantity, mode) =>
    set((state) => {
      const existingIndex = state.items.findIndex((i) => i.productId === product.id);
      if (existingIndex >= 0) {
        const next = [...state.items];
        const target = next[existingIndex];
        next[existingIndex] = {
          ...target,
          quantity: mode === 'set' ? quantity : target.quantity + quantity,
        };
        return { items: next };
      }
      return {
        items: [
          ...state.items,
          createLineFromProduct(product, quantity, state.globalMarkupPercent),
        ],

      };
    }),

  addBatchProducts: (entries, replaceAll = false) =>
    set((state) => {
      const baseItems = replaceAll ? [] : [...state.items];
      for (const { product, quantity } of entries) {
        if (quantity <= 0) continue;
        const idx = baseItems.findIndex((row) => row.productId === product.id);
        if (idx >= 0) {
          baseItems[idx] = {
            ...baseItems[idx],
            quantity: baseItems[idx].quantity + quantity,
          };
        } else {
          baseItems.push(createLineFromProduct(product, quantity, state.globalMarkupPercent));
        }
      }
      return {
        items: baseItems,

        ...(replaceAll ? { quoteNo: generateQuoteNo(state.quoteNoPrefix) } : {}),
      };
    }),

  applyMissingRecommendations: (recItems) => {
    const entries: Array<{ product: ProductItem; quantity: number }> = [];
    for (const rec of recItems) {
      const prod = getProductById(rec.productId);
      if (prod) {
        entries.push({ product: prod, quantity: rec.quantity });
      }
    }
    if (entries.length > 0) {
      get().addBatchProducts(entries, false);
    }
  },

  updateItemQuantity: (lineId, quantity) =>
    set((state) => {
      if (quantity <= 0) {
        return {
          items: state.items.filter((row) => row.id !== lineId),

        };
      }
      return {
        items: state.items.map((row) =>
          row.id === lineId ? { ...row, quantity } : row
        ),

      };
    }),

  updateItemUnitPrice: (lineId, newPrice) =>
    set((state) => ({
      items: state.items.map((row) => {
        if (row.id !== lineId) return row;
        const cleanPrice = Math.max(0, toCents(newPrice) / 100);
        const backMarkup =
          row.wholesalePrice > 0
            ? Number(((cleanPrice / row.wholesalePrice) * 100).toFixed(1))
            : state.globalMarkupPercent;
        return {
          ...row,
          customerUnitPrice: cleanPrice,
          rowMarkupPercent: backMarkup,
          isPriceLocked: true,
        };
      }),

    })),

  toggleItemPriceLock: (lineId) =>
    set((state) => ({
      items: state.items.map((row) => {
        if (row.id !== lineId) return row;
        if (row.isPriceLocked) {
          return {
            ...row,
            isPriceLocked: false,
            rowMarkupPercent: state.globalMarkupPercent,
            customerUnitPrice: calcCustomerPrice(
              row.wholesalePrice,
              state.globalMarkupPercent
            ),
          };
        }
        return {
          ...row,
          isPriceLocked: true,
        };
      }),

    })),

  updateItemRemark: (lineId, remark) =>
    set((state) => ({
      items: state.items.map((row) =>
        row.id === lineId ? { ...row, remark: remark.trim() } : row
      ),
    })),

  removeItem: (lineId) =>
    set((state) => ({
      items: state.items.filter((row) => row.id !== lineId),

    })),

  removeItemsByProductIds: (productIds) =>
    set((state) => ({
      items: state.items.filter((row) => !productIds.includes(row.productId)),

    })),

  setLeftTab: (tab) => set({ leftTab: tab }),
  setMobileTab: (tab) => set({ mobileTab: tab }),
  setCatalogDrawerOpen: (open) => set({ isCatalogDrawerOpen: open }),
  setExportModalOpen: (open) => set({ isExportModalOpen: open }),

  appendMessage: (msg) =>
    set((state) => ({ messages: [...state.messages, msg] })),

  updateMessageContent: (id, patch) =>
    set((state) => ({
      messages: state.messages.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    })),

  setAgentThinking: (thinking, label) =>
    set({
      isAgentThinking: thinking,
      thinkingLabel: label || '正在连接企业私有目录与大模型引擎...',
    }),
});

export const useQuoteStore = create<QuoteState>(quoteStateCreator);
