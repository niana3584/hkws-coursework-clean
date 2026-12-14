import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Router } from 'express';
import { z } from 'zod';

const id = z.string().regex(/^[a-f0-9]{32}$/);
const timestamp = z.string().datetime({ offset: true });
const money = z.number().min(0).max(1_000_000_000).refine((amount) => Number(amount.toFixed(2)) === amount);
const line = z.object({
  id: z.string().min(1).max(120), productId: z.string().min(1).max(100),
  category: z.enum(['barrier', 'cctv', 'access', 'service']),
  name: z.string().trim().min(1).max(200), model: z.string().max(80), unit: z.string().max(30), specs: z.string().max(2500),
  quantity: z.number().int().min(1).max(99999), wholesalePrice: money.max(1_000_000), customerUnitPrice: money.max(1_000_000),
  rowMarkupPercent: z.number().min(0), isPriceLocked: z.boolean(), isCustom: z.boolean().optional(), remark: z.string().max(250).optional(),
});
const quote = z.object({
  id, quoteNo: z.string().min(1).max(80), projectName: z.string().trim().min(1).max(200), customerName: z.string().max(200),
  creator: z.string().max(120), createdAt: timestamp, updatedAt: timestamp, businessType: z.literal('security'),
  status: z.enum(['draft', 'final']), version: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER - 1), favorite: z.boolean(),
  comparisonBaseId: id.optional(),
  items: z.array(line).max(200).refine((rows) => new Set(rows.map((row) => row.id)).size === rows.length),
  globalMarkupPercent: z.number().int().min(100).max(200), taxMode: z.enum(['none', 'normal_3', 'vat_13']), taxBasis: z.literal('add-on'),
  discountAmount: money, wipeDiscount: money, marginFloor: z.number().min(0).max(100), targetBudget: money.nullable(),
});

function directory() {
  return process.env.QUOTE_STORAGE_DIR || resolve(__dirname, '../../quote-storage');
}

function quotePath(quoteId: string) {
  return resolve(directory(), `${quoteId}.json`);
}

function readQuote(quoteId: string) {
  try {
    return quote.parse(JSON.parse(readFileSync(quotePath(quoteId), 'utf8')));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

export const quoteRouter = Router();

quoteRouter.get('/', (_req, res) => {
  mkdirSync(directory(), { recursive: true, mode: 0o700 });
  const summaries = readdirSync(directory()).flatMap((file) => {
    const parsed = id.safeParse(file.replace(/\.json$/, ''));
    if (!file.endsWith('.json') || !parsed.success) return [];
    const doc = readQuote(parsed.data);
    if (!doc) return [];
    const { id: quoteId, quoteNo, projectName, customerName, status, favorite, updatedAt, version } = doc;
    return [{ id: quoteId, quoteNo, projectName, customerName, status, favorite, updatedAt, version }];
  });
  res.json(summaries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
});

quoteRouter.get('/:id', (req, res) => {
  const parsed = id.safeParse(req.params.id);
  const doc = parsed.success ? readQuote(parsed.data) : undefined;
  if (!doc) { res.status(404).json({ error: { code: 'QUOTE_NOT_FOUND', message: '报价不存在' } }); return; }
  res.json(doc);
});

quoteRouter.put('/:id', (req, res) => {
  const parsed = quote.safeParse(req.body);
  if (!parsed.success || parsed.data.id !== req.params.id) {
    res.status(400).json({ error: { code: 'INVALID_QUOTE', message: '报价字段不符合要求，请检查数量、金额与明细' } });
    return;
  }
  const incoming = parsed.data;
  // These synchronous operations form one transaction within the single Express instance.
  const saved = readQuote(incoming.id);
  if (incoming.version !== (saved?.version ?? 0)) {
    res.status(409).json({ error: { code: 'QUOTE_VERSION_CONFLICT', message: '另一台设备已保存更新，请载入该版本或另存副本' } });
    return;
  }
  const now = new Date().toISOString();
  const next = { ...incoming, createdAt: saved?.createdAt ?? now, updatedAt: now, version: incoming.version + 1 };
  mkdirSync(directory(), { recursive: true, mode: 0o700 });
  const temporary = resolve(directory(), `${incoming.id}.${randomUUID()}.tmp`);
  try {
    writeFileSync(temporary, JSON.stringify(next), { flag: 'wx', mode: 0o600, flush: true });
    renameSync(temporary, quotePath(incoming.id));
  } finally {
    rmSync(temporary, { force: true });
  }
  res.json(next);
});
