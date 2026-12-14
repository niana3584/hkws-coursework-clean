import { z } from 'zod';
import { createDataReader } from './dataFile';
import { ICatalogRepository } from './types';

const catalogSchema = z.array(z.object({
  id: z.string().min(1).max(80),
  category: z.enum(['barrier', 'cctv', 'access', 'service']),
  model: z.string().max(80),
  name: z.string().max(200),
  specs: z.string(),
  unit: z.string(),
  wholesalePrice: z.number().finite().nonnegative(),
  keywords: z.array(z.string()),
  image: z.string().regex(/^\/catalog-images\/[a-z0-9-]+\.jpg$/).optional(),
  tags: z.array(z.string()).optional(),
  enabled: z.boolean().default(true),
})).refine((items) => new Set(items.map((item) => item.id)).size === items.length);

const scriptPresetsSchema = z.array(z.object({
  id: z.string(),
  label: z.string(),
  customerPrompt: z.string(),
  wechatReply: z.string(),
  alternativeReply: z.string(),
  subtextAnalysis: z.string(),
  nextStepGuide: z.string(),
  avoidTip: z.string(),
}));

const readCatalog = createDataReader('catalog.json', (raw) => {
  const items = catalogSchema.parse(JSON.parse(raw)).filter((item) => item.enabled);
  return { items, byId: new Map(items.map((item) => [item.id, item])) };
});

export const catalogRepository: ICatalogRepository = {
  getAll: () => readCatalog().items,
  getById: (id) => readCatalog().byId.get(id),
  // Only these fields are sent to the LLM.
  getPromptSummary: () => readCatalog().items.map(({ id, category, model, name, specs, unit }) => ({
    id, category, model, name, specs, unit,
  })),
  getScriptPresets: createDataReader('scripts-presets.json', (raw) => scriptPresetsSchema.parse(JSON.parse(raw))),
};
