import rawCatalog from '../../server/data/catalog.json';
import tenant from '../../server/data/tenant.json';
import presets from '../../server/data/scripts-presets.json';
import type { ProductItem, QuoteDocument } from '../types/quote';
import { ApiClientError } from './apiClient';

const catalog = rawCatalog as ProductItem[];
const storageKey = 'zhimou-coursework-demo-quotes-v1';
let memory: Record<string, QuoteDocument> = {};
let authenticated = true;

function drafts() {
  try { return JSON.parse(localStorage.getItem(storageKey) || '{}') as Record<string, QuoteDocument>; }
  catch { return memory; }
}

function saveDrafts(value: Record<string, QuoteDocument>) {
  memory = value;
  try { localStorage.setItem(storageKey, JSON.stringify(value)); } catch { /* Browser-only fallback. */ }
}

function payload(body: RequestInit['body']): Record<string, unknown> {
  if (body instanceof FormData) {
    if (body.getAll('files').length) {
      throw new ApiClientError(422, 'DEMO_TEXT_ONLY', '课程公开演示仅处理虚构文字，不上传或识别真实附件。');
    }
    return JSON.parse(String(body.get('payload') || '{}')) as Record<string, unknown>;
  }
  return typeof body === 'string' ? JSON.parse(body) as Record<string, unknown> : {};
}

export async function demoApiRequest<T>(path: string, options: RequestInit): Promise<T> {
  if (options.signal?.aborted) throw new ApiClientError(0, 'REQUEST_CANCELLED', '请求已取消');
  const method = options.method || 'GET';
  let result: unknown;

  if (path === '/api/config/public') {
    result = { vendorName: '课程演示', version: '课程版', tenant,
      license: { edition: '课程作业', isExpired: false, expiresAt: null, vendorContact: null } };
  } else if (path === '/api/auth/login') {
    authenticated = true;
    result = { authenticated: true };
  } else if (path === '/api/auth/logout') {
    authenticated = false;
    result = { authenticated: false };
  } else if (path === '/api/auth/me') {
    if (!authenticated) throw new ApiClientError(401, 'DEMO_SIGNED_OUT', '已退出课程演示');
    result = { authenticated: true, expiresAt: Date.now() + 86_400_000 };
  } else if (path === '/api/catalog') {
    result = { items: catalog, tenant, scriptPresets: presets, initialPreloadItems: tenant.initialPreloadItems };
  } else if (path === '/api/quotes') {
    result = Object.values(drafts()).map(({ id, quoteNo, projectName, customerName, status, favorite, updatedAt, version }) =>
      ({ id, quoteNo, projectName, customerName, status, favorite, updatedAt, version }));
  } else if (path.startsWith('/api/quotes/')) {
    const id = decodeURIComponent(path.slice('/api/quotes/'.length));
    const values = drafts();
    if (method === 'PUT') {
      const incoming = payload(options.body) as unknown as QuoteDocument;
      if (incoming.id !== id || !Array.isArray(incoming.items) || incoming.items.length > 200) {
        throw new ApiClientError(400, 'INVALID_QUOTE', '演示报价字段不符合要求');
      }
      if (incoming.version !== (values[id]?.version || 0)) {
        throw new ApiClientError(409, 'QUOTE_VERSION_CONFLICT', '演示草稿已有更新，请重新载入');
      }
      const now = new Date().toISOString();
      result = { ...incoming, version: incoming.version + 1, createdAt: values[id]?.createdAt || now, updatedAt: now };
      values[id] = result as QuoteDocument;
      saveDrafts(values);
    } else {
      if (!values[id]) throw new ApiClientError(404, 'QUOTE_NOT_FOUND', '未找到本浏览器中的演示草稿');
      result = values[id];
    }
  } else if (path === '/api/agent/script') {
    const data = payload(options.body);
    const text = String(data.customerMessage || '');
    const preset = presets.find((item) => text.includes(item.label.replace('演示：', ''))) || presets[0];
    result = { ...preset, meta: { modelUsed: '课程本地演示规则', isFallback: true, latencyMs: 0 } };
  } else if (path === '/api/agent/quote') {
    const data = payload(options.body);
    const text = String(data.message || '');
    const operations: Array<Record<string, unknown>> = [];
    if (/清空|重建/.test(text)) operations.push({ type: 'clear_quote' });
    if (/系数|加价|倍率/.test(text)) {
      const multiplier = Math.min(200, Math.max(100, Number(text.match(/(\d{2,3})\s*%/)?.[1] || 125)));
      operations.push({ type: 'set_multiplier', multiplier });
    } else if (/税/.test(text)) {
      operations.push({ type: 'set_tax_rate', taxRate: text.includes('13') ? 13 : text.includes('3') ? 3 : 0 });
    } else if (/抹零/.test(text)) {
      operations.push({ type: 'apply_rounding', enabled: !/取消|撤销/.test(text) });
    } else if (!/清空/.test(text)) {
      const category = /门禁|刷脸/.test(text) ? 'access' : /道闸|出入口/.test(text) ? 'barrier' : 'cctv';
      const product = catalog.find((item) => text.includes(item.model)) ||
        catalog.find((item) => item.category === category && item.tags?.includes('cctv-camera')) ||
        catalog.find((item) => item.category === category) || catalog[0];
      const quantity = Math.min(99, Math.max(1, Number(text.match(/(\d+)\s*(?:路|台|套|个)/)?.[1] || 4)));
      operations.push(/删除|移除/.test(text)
        ? { type: 'remove_item', productId: product.id }
        : { type: 'add_or_update_item', productId: product.id, quantity, mode: /设为|改为/.test(text) ? 'set' : 'add', catalogItem: product });
    }
    result = { reply: '课程演示：已依据本地示例规则处理指令。设备价格和经营规则均为虚构数据，未调用外部模型。',
      operations, missingSuggestions: [], meta: { modelUsed: '课程本地演示规则', isFallback: true, latencyMs: 0 } };
  } else {
    throw new ApiClientError(404, 'DEMO_ROUTE_UNAVAILABLE', '该功能不在课程公开演示范围内');
  }
  return structuredClone(result) as T;
}
