import { z } from 'zod';
import { createDataReader } from './dataFile';
import { ITenantRepository } from './types';

const tenantSchema = z.object({
  companyName: z.string(),
  shortBrandName: z.string(),
  englishBadge: z.string(),
  headerSubtitle: z.string(),
  canvasSubtitle: z.string(),
  catalogDrawerTitle: z.string(),
  excelCustomerTitle: z.string(),
  excelCustomerSubtitle: z.string(),
  excelInternalTitle: z.string(),
  excelFilePrefix: z.string(),
  quoteNoPrefix: z.string(),
  defaultProjectName: z.string(),
  defaultSalesName: z.string(),
  defaultSalesPhone: z.string(),
  defaultValidDays: z.number().int().positive(),
  standardTerms: z.string(),
  servicePromiseLine: z.string(),
  marginRedlinePercent: z.number().min(0).max(100),
  redlineApproverTitle: z.string(),
  scriptAdvantageHint: z.string(),
  welcomeMessage: z.string(),
  quickCapsules: z.array(z.string()),
  initialPreloadItems: z.array(z.object({
    productId: z.string().min(1).max(80),
    quantity: z.number().int().min(1).max(99999),
  })),
});

const getTenantConfig = createDataReader('tenant.json', (raw) => tenantSchema.parse(JSON.parse(raw)));

export const tenantRepository: ITenantRepository = {
  getTenantConfig,
  getPublicTenantView: () => {
    const { companyName, shortBrandName, englishBadge, headerSubtitle } = getTenantConfig();
    return { companyName, shortBrandName, englishBadge, headerSubtitle };
  },
};
