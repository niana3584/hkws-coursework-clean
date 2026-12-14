import { createStore } from 'zustand/vanilla';
import { priceQuote, quoteMarginPercent } from '../domain/quotePlanning';
import { AI_REQUEST_TIMEOUT_MS, ApiClientError, agentRequestBody, apiRequest, getApiSessionSignal, type AgentUploadProgress } from './apiClient';
import { getAllCatalogProducts } from './catalogService';
import { getQuoteDocument, quoteStateCreator, useQuoteStore } from '../store/useQuoteStore';
import {
  AgentDeviceLine,
  MissingRecommendation,
  ProductItem,
  QuoteLineItem,
  TAX_CONFIG,
} from '../types/quote';

type BackendQuoteOperation =
  | { type: 'add_or_update_item'; productId: string; quantity: number; mode: 'add' | 'set'; catalogItem: ProductItem }
  | { type: 'remove_item'; productId: string }
  | { type: 'clear_quote' }
  | { type: 'set_multiplier'; multiplier: number }
  | { type: 'set_tax_rate'; taxRate: 0 | 3 | 13 }
  | { type: 'apply_rounding'; enabled: boolean };

interface BackendMissingSuggestion {
  id: string;
  title: string;
  reason: string;
  recommendedItems: Array<{
    productId: string;
    quantity: number;
    catalogItem: ProductItem;
  }>;
}

interface QuoteAgentApiResponse {
  reply: string;
  attachmentNotices?: string[];
  projectName?: string;
  operations: BackendQuoteOperation[];
  missingSuggestions: BackendMissingSuggestion[];
  meta: {
    modelUsed: string;
    isFallback: boolean;
    latencyMs: number;
  };
}

/**
 * 画布实时 BOM 防漏配雷达（基于已认证下发的商品目录做本地即时依赖提示）
 */
export function detectMissingRecommendations(
  items: QuoteLineItem[]
): MissingRecommendation[] {
  const catalog = getAllCatalogProducts();
  const count = (tag: string) => items.reduce((sum, row) => sum + (catalog.find((product) => product.id === row.productId)?.tags?.includes(tag) ? row.quantity : 0), 0);
  type Accessory = [tag: string, quantity: number, preferred?: RegExp];
  const result: MissingRecommendation[] = [];
  const suggest = (id: string, title: string, reason: string, missing: Accessory[]) => {
    const additions = missing.flatMap(([tag, quantity, preferred]) => {
      if (!quantity || count(tag)) return [];
      const candidates = catalog.filter((product) => product.tags?.includes(tag) && (!preferred || preferred.test(product.model)));
      const product = candidates[0];
      return product ? [{ productId: product.id, model: product.model, name: product.name, unit: product.unit, quantity }] : [];
    });
    if (additions.length) result.push({ id, title, reason, items: additions });
  };
  suggest('rec-barrier-radar', '出入口道闸系统防漏配提醒', '根据目录核对防砸雷达、立柱及现场施工范围。未定价的施工服务需另行确认。', [
    ['barrier-radar', count('barrier-gate'), /^DS-TMG03A\(防砸\)/i],
    ['barrier-column', count('barrier-camera')],
  ]);
  const cameras = count('cctv-camera');
  suggest('rec-cctv-storage', '监控录像存储/PoE供电漏配提醒', '根据点位数量、实际供电与录像周期确认后端存储和供电。', [
    ['cctv-nvr', cameras ? Math.ceil(cameras / (cameras <= 16 ? 16 : 32)) : 0, cameras <= 16 ? /^DS-\d{2}16N/ : /^DS-\d{2}32N/],
    ['cctv-disk', cameras ? Math.ceil(cameras / 6) : 0, /^ST4000/],
    ['cctv-poe', cameras >= 4 && items.some((row) => /(?<!非|无)PoE/i.test(row.model + ' ' + row.name) && !/非PoE|无PoE/i.test(row.model)) ? Math.ceil(cameras / 16) : 0, /1518P/],
  ]);
  suggest('rec-access-face', '人行摆闸缺少刷脸核验终端', '是否使用人脸识别及终端与摆闸的安装兼容性需现场确认。', [['access-face', count('access-swing') * 2]]);
  return result;
}

function nowTimeStr(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * 调用真实服务端 POST /api/agent/quote，执行白名单结构化操作并流式渲染回复
 * 若请求报错，抛出异常由调用方 Toast 提示且不清空输入框
 */
export async function processUserAgentCommand(rawInput: string, files: readonly File[] = [], signal?: AbortSignal, uploadProgress?: AgentUploadProgress): Promise<void> {
  const text = rawInput.trim() || (files.length ? '请根据上传资料提取点位、数量和型号，并给出可核实的配单建议。' : '');
  if (!text) return;

  const store = useQuoteStore.getState();
  const session = getApiSessionSignal();

  // Build recent 8 rounds (up to 16 messages) BEFORE appending current user msg
  const history = store.messages
    .filter((m) => m.id !== 'msg-welcome-1' && m.content.trim().length > 0)
    .slice(-16)
    .map((m) => ({
      role: m.role,
      content: m.content.slice(0, 3000),
    }));

  const currentQuoteSnapshot = {
    projectName: store.projectName,
    globalMarkupPercent: store.globalMarkupPercent,
    taxRate: TAX_CONFIG[store.taxMode].ratePercent,
    isRounded: store.wipeDiscount > 0,
    items: store.items.filter((item) => !item.isCustom).map((item) => ({
      productId: item.productId,
      model: item.model,
      name: item.name,
      quantity: item.quantity,
      isPriceLocked: item.isPriceLocked,
    })),
  };

  // Start staged thinking animation while awaiting real LLM response
  const thinkingStages = [
    '正在连接企业商品目录与工程规则库...',
    '大模型正在解析配单意图与 BOM 拓扑...',
    '正在执行服务端型号白名单校验与底价回填...',
  ];
  let stageIdx = 0;
  store.setAgentThinking(true, thinkingStages[0]);
  const stageTimer = setInterval(() => {
    if (session.aborted) return;
    stageIdx = Math.min(thinkingStages.length - 1, stageIdx + 1);
    useQuoteStore.getState().setAgentThinking(true, thinkingStages[stageIdx]);
  }, 2000);

  let response: QuoteAgentApiResponse;
  try {
    response = await apiRequest<QuoteAgentApiResponse>('/api/agent/quote', {
      method: 'POST',
      timeoutMs: AI_REQUEST_TIMEOUT_MS,
      signal,
      uploadProgress,
      body: agentRequestBody({
        message: text,
        history,
        currentQuote: currentQuoteSnapshot,
      }, files),
    });
  } finally {
    clearInterval(stageTimer);
    if (!session.aborted) useQuoteStore.getState().setAgentThinking(false);
  }
  if (session.aborted || signal?.aborted) return;
  const latest = useQuoteStore.getState();
  if (latest.items !== store.items || latest.projectName !== store.projectName ||
      latest.quoteNo !== store.quoteNo || latest.globalMarkupPercent !== store.globalMarkupPercent ||
      latest.taxMode !== store.taxMode || latest.wipeDiscount !== store.wipeDiscount ||
      latest.id !== store.id || latest.discountAmount !== store.discountAmount || latest.isPrivacyMode) {
    throw new ApiClientError(409, 'QUOTE_CHANGED', '报价单在分析期间已有改动，请重新提交指令。');
  }

  const staged = createStore(quoteStateCreator);
  staged.setState(getQuoteDocument(latest));
  // Apply projectName update if suggested
  const actionSummary: string[] = [];
  const devices: AgentDeviceLine[] = [];
  if (response.projectName) {
    staged.getState().setProjectName(response.projectName);
    actionSummary.push(`方案名称 → ${response.projectName}`);
  }

  // Apply whitelist-verified operations sequentially
  let shouldApplyWipeAfterOps: boolean | null = null;

  for (const op of response.operations) {
    if (op.type === 'clear_quote') {
      staged.setState({ items: [] });
      devices.length = 0;
      if (response.projectName) {
        staged.getState().setProjectName(response.projectName);
      }
      actionSummary.push('已清空原明细并重建方案');
    } else if (op.type === 'add_or_update_item') {
      const mode = op.mode;
      staged
        .getState()
        .upsertProductWithMode(op.catalogItem, op.quantity, mode);
      const prefix = mode === 'set' ? `设为 ${op.quantity}` : `+${op.quantity}`;
      const { id: productId, model, name, category, unit } = op.catalogItem;
      const previous = devices.findIndex((d) => d.productId === productId && d.action !== 'remove');
      const entry: AgentDeviceLine = { productId, model, name: name.split('（')[0], category, unit, quantity: op.quantity, action: mode };
      if (previous >= 0 && mode === 'add') devices[previous] = { ...devices[previous], quantity: devices[previous].quantity + op.quantity };
      else if (previous >= 0) devices[previous] = entry;
      else devices.push(entry);
      actionSummary.push(
        `${prefix} ${op.catalogItem.unit} ${op.catalogItem.model} (${op.catalogItem.name.split('（')[0]})`
      );
    } else if (op.type === 'remove_item') {
      const existing = staged
        .getState()
        .items.find((i) => i.productId === op.productId);
      staged.getState().removeItemsByProductIds([op.productId]);
      if (existing) devices.push({ productId: existing.productId, model: existing.model, name: existing.name, category: existing.category, unit: existing.unit, quantity: existing.quantity, action: 'remove' });
      actionSummary.push(
        existing ? `已移除 ${existing.model}` : `已移除 ${op.productId}`
      );
    } else if (op.type === 'set_multiplier') {
      const lockedCount = staged
        .getState()
        .items.filter((i) => i.isPriceLocked).length;
      staged.getState().setGlobalMarkupPercent(op.multiplier);
      actionSummary.push(
        lockedCount > 0
          ? `全局系数 → ${op.multiplier}%（跳过 ${lockedCount} 项锁价）`
          : `全局系数 → ${op.multiplier}%`
      );
    } else if (op.type === 'set_tax_rate') {
      const mode =
        op.taxRate === 13 ? 'vat_13' : op.taxRate === 3 ? 'normal_3' : 'none';
      staged.getState().setTaxMode(mode);
      actionSummary.push(`税率 → ${TAX_CONFIG[mode].label}`);
    } else if (op.type === 'apply_rounding') {
      shouldApplyWipeAfterOps = op.enabled;
    }
  }

  if (shouldApplyWipeAfterOps === true) {
    const wiped = staged.getState().applySmartWipe();
    if (wiped > 0) {
      actionSummary.push(
        `商务优惠抹零 -¥${wiped.toLocaleString('zh-CN', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`
      );
    }
  } else if (shouldApplyWipeAfterOps === false) {
    staged.getState().undoWipe();
    actionSummary.push('已取消商务抹零');
  }

  const proposed = getQuoteDocument(staged.getState());
  const after = priceQuote(proposed);
  const changedPrice = proposed.items !== latest.items || proposed.globalMarkupPercent !== latest.globalMarkupPercent ||
    proposed.taxMode !== latest.taxMode || proposed.wipeDiscount !== latest.wipeDiscount;
  if (changedPrice && proposed.items.length && quoteMarginPercent(after) < proposed.marginFloor) {
    throw new ApiClientError(422, 'AI_MARGIN_LIMIT', '拟议改动触及利润限制，原报价已保留。请在报价工具中试算。');
  }
  useQuoteStore.setState(proposed);

  // API succeeded: commit user message to chat history
  useQuoteStore.getState().appendMessage({
    id: `msg-user-${Date.now()}`,
    role: 'user',
    content: text,
    timestamp: nowTimeStr(),
  });

  // Map verified missingSuggestions to chat recommendations
  const recommendations: MissingRecommendation[] = (
    response.missingSuggestions || []
  ).map((sug) => ({
    id: sug.id,
    title: sug.title,
    reason: sug.reason,
    items: sug.recommendedItems.map((ri) => ({
      productId: ri.productId,
      model: ri.catalogItem.model,
      name: ri.catalogItem.name.split('（')[0],
      quantity: ri.quantity,
      unit: ri.catalogItem.unit,
    })),
  }));

  const assistantMsgId = `msg-ai-${Date.now()}`;
  const modelBadge = response.meta?.isFallback
    ? `${response.meta.modelUsed} (容灾)`
    : response.meta?.modelUsed;

  useQuoteStore.getState().appendMessage({
    id: assistantMsgId,
    role: 'assistant',
    content: '',
    timestamp: nowTimeStr(),
    actionSummary,
    devices,
    recommendations,
    modelBadge,
    isStreaming: true,
  });

  const fullText = [response.reply, ...(response.attachmentNotices ?? [])].join('\n\n');
  const stepSize = 5;
  for (let i = stepSize; i < fullText.length; i += stepSize) {
    if (session.aborted) return;
    useQuoteStore.getState().updateMessageContent(assistantMsgId, {
      content: fullText.slice(0, i),
    });
    await new Promise((r) => setTimeout(r, 16));
  }

  if (session.aborted) return;
  useQuoteStore.getState().updateMessageContent(assistantMsgId, {
    content: fullText,
    isStreaming: false,
  });
}
