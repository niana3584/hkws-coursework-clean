import { getAllCatalogProducts } from './catalogService';
import type { ProductCategory, ProductItem } from '../types/quote';

/**
 * Product image resolution.
 *
 * Quote lines are persisted by the server without an `image` field (the quote schema
 * strips unknown keys, and the dirty-check compares against the saved copy), so images
 * are never stored on a line. They are resolved at render time from the loaded catalog:
 * explicit image → catalog by productId → catalog by normalised model.
 * Local real catalogs that replace /catalog-images/<id>.jpg take effect with no code change.
 */

const IMAGE_PATTERN = /^\/catalog-images\/[a-z0-9-]+\.jpg$/;
const normaliseModel = (model: string) => model.normalize('NFKC').toUpperCase().replace(/\s+/g, '');

let indexedFrom: ProductItem[] | null = null;
let byId = new Map<string, ProductItem>();
let byModel = new Map<string, ProductItem>();

function ensureIndex() {
  const catalog = getAllCatalogProducts();
  if (catalog === indexedFrom) return;
  indexedFrom = catalog;
  byId = new Map(catalog.map((item) => [item.id, item]));
  byModel = new Map();
  for (const item of catalog) {
    const key = normaliseModel(item.model);
    if (key && !byModel.has(key)) byModel.set(key, item);
  }
}

export interface ProductRef {
  productId?: string;
  model?: string;
  image?: string;
}

export function resolveCatalogProduct(ref: ProductRef): ProductItem | undefined {
  ensureIndex();
  return (ref.productId ? byId.get(ref.productId) : undefined)
    ?? (ref.model ? byModel.get(normaliseModel(ref.model)) : undefined);
}

export function resolveProductImage(ref: ProductRef): string | undefined {
  const candidate = ref.image ?? resolveCatalogProduct(ref)?.image;
  return candidate && IMAGE_PATTERN.test(candidate) ? candidate : undefined;
}

export function productBrand(model: string, category: ProductCategory, isCustom?: boolean) {
  if (isCustom) return '';
  const upper = model.trim().toUpperCase();
  const local = upper.startsWith('XSY-') || (category === 'service' && !upper.startsWith('DS-'));
  return local ? '' : '海康威视';
}
