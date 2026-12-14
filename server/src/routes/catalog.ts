import { Router } from 'express';
import { catalogRepository } from '../repositories/catalogRepository';
import { tenantRepository } from '../repositories/tenantRepository';

export const catalogRouter = Router();

/**
 * GET /api/catalog
 * 强制鉴权 + 商业授权有效校验后，才下发权威商品库（含批发底价）、话术预置场景与首屏示例配置
 */
catalogRouter.get('/', (_req, res) => {
  const items = catalogRepository.getAll();
  const scriptPresets = catalogRepository.getScriptPresets();
  const { initialPreloadItems, ...tenant } = tenantRepository.getTenantConfig();
  const ids = new Set(items.map((item) => item.id));

  res.json({
    items,
    scriptPresets,
    initialPreloadItems: initialPreloadItems.filter(({ productId }) => ids.has(productId)),
    tenant,
  });
});
