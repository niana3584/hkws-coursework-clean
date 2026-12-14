import { apiRequest, getApiSessionSignal } from './apiClient';
import { ProductCategory, ProductItem, SalesScriptPreset, TenantPublicConfig } from '../types/quote';

export interface CatalogBootstrapPayload {
  items: ProductItem[];
  scriptPresets: SalesScriptPreset[];
  initialPreloadItems: Array<{ productId: string; quantity: number }>;
  tenant: TenantPublicConfig;
}

let runtimeCatalog: ProductItem[] = [];
let runtimeScriptPresets: SalesScriptPreset[] = [];

export async function loadAuthenticatedCatalog(signal?: AbortSignal): Promise<CatalogBootstrapPayload> {
  const session = getApiSessionSignal();
  const payload = await apiRequest<CatalogBootstrapPayload>('/api/catalog', {
    method: 'GET',
    signal,
  });
  if (!session.aborted && !signal?.aborted) {
    runtimeCatalog = payload.items;
    runtimeScriptPresets = payload.scriptPresets;
  }
  return payload;
}

export function clearCachedCatalog(): void {
  runtimeCatalog = [];
  runtimeScriptPresets = [];
}

export function getAllCatalogProducts(): ProductItem[] {
  return runtimeCatalog;
}

export function getCachedScriptPresets(): SalesScriptPreset[] {
  return runtimeScriptPresets;
}

export function getProductById(productId: string): ProductItem | undefined {
  return runtimeCatalog.find((item) => item.id === productId);
}

export async function fetchCatalogProducts(params?: {
  category?: ProductCategory | 'all';
  keyword?: string;
}): Promise<ProductItem[]> {
  const list =
    runtimeCatalog.length > 0
      ? runtimeCatalog
      : (await loadAuthenticatedCatalog()).items;

  if (!params) return list;

  return list.filter((item) => {
    const matchCategory =
      !params.category || params.category === 'all' || item.category === params.category;
    if (!matchCategory) return false;

    const q = params.keyword?.trim().toLowerCase();
    if (!q) return true;

    return (
      item.model.toLowerCase().includes(q) ||
      item.name.toLowerCase().includes(q) ||
      item.specs.toLowerCase().includes(q) ||
      item.keywords.some((kw) => kw.toLowerCase().includes(q))
    );
  });
}
