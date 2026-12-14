const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { mkdtempSync, readFileSync } = require('node:fs');
const { createServer } = require('node:http');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');

const code = randomBytes(16).toString('hex');
const directory = mkdtempSync(join(tmpdir(), 'zhimu-quote-test-'));
Object.assign(process.env, { APP_ACCESS_CODE: code, SESSION_SECRET: randomBytes(32).toString('hex'),
  NODE_ENV: 'test', COOKIE_SECURE: 'false', LICENSE_EXPIRES_AT: '', QUOTE_STORAGE_DIR: directory });

test('protected drafts retain price snapshots and reject stale concurrent saves', async (context) => {
  const server = createServer(require('../dist/app').createApp());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  context.after(() => server.close());
  const root = `http://127.0.0.1:${server.address().port}`;
  const login = async () => {
    const response = await fetch(root + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accessCode: code }) });
    assert.equal(response.status, 200);
    return response.headers.get('set-cookie').split(';')[0];
  };
  const [pc, mobile] = await Promise.all([login(), login()]);
  const id = randomBytes(16).toString('hex');
  const timestamp = new Date().toISOString();
  const doc = { id, quoteNo: 'DEMO-001', projectName: '脱敏项目', customerName: '示例客户', creator: '测试销售',
    createdAt: timestamp, updatedAt: timestamp, businessType: 'security', status: 'draft', version: 0, favorite: true,
    globalMarkupPercent: 115, taxMode: 'vat_13', taxBasis: 'add-on', discountAmount: 36, wipeDiscount: 15,
    marginFloor: 8, targetBudget: 1000, items: [{ id: 'line-test', productId: 'catalog-historical-id',
      category: 'service', model: 'TEST', name: '示例服务', unit: '项', specs: '', quantity: 2, wholesalePrice: 321.23,
      customerUnitPrice: 700, rowMarkupPercent: 115, isPriceLocked: true, remark: '内部示例' }] };
  const url = root + '/api/quotes/' + id;
  const put = (cookie, current) => fetch(url, { method: 'PUT', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(current) });
  assert.equal((await fetch(url)).status, 401);
  assert.equal((await put(pc, { ...doc, items: [{ ...doc.items[0], quantity: 1.5 }] })).status, 400);
  const first = await put(pc, doc);
  assert.equal(first.status, 200);
  const created = await first.json();
  assert.equal(created.version, 1);
  const read = await (await fetch(url, { headers: { cookie: mobile } })).json();
  assert.deepEqual(read, created);

  const concurrent = await Promise.all([put(pc, { ...read, projectName: 'PC' }), put(mobile, { ...read, projectName: '手机' })]);
  assert.deepEqual(concurrent.map((res) => res.status).sort(), [200, 409]);
  const saved = JSON.parse(readFileSync(join(directory, id + '.json'), 'utf8'));
  assert.equal(saved.version, 2);
  assert.equal(saved.items[0].wholesalePrice, 321.23);
  assert.equal(saved.wipeDiscount, 15);
  const [summary] = await (await fetch(root + '/api/quotes', { headers: { cookie: mobile } })).json();
  assert.equal(summary.favorite, true);
  assert(!('items' in summary));
});
