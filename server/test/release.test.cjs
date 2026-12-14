const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { execFileSync, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const { createServer } = require('node:http');
const path = require('node:path');
const { test } = require('node:test');

const accessCode = randomBytes(16).toString('hex');
const env = {
  ...process.env,
  NODE_ENV: 'test',
  APP_ACCESS_CODE: accessCode,
  SESSION_SECRET: randomBytes(32).toString('hex'),
  COOKIE_SECURE: 'auto',
  LICENSE_EXPIRES_AT: '2027-01-31',
  LLM_API_KEY: 'local-test-provider',
  LLM_QUOTE_MODEL: 'quote-test',
  LLM_SCRIPT_MODEL: 'script-test',
  SCRIPT_LLM_BASE_URL: '',
  SCRIPT_LLM_API_KEY: '',
  FALLBACK_LLM_BASE_URL: '',
  FALLBACK_LLM_MODEL: '',
  FALLBACK_LLM_API_KEY: '',
  ALLOWED_ORIGINS: '',
};

const envPath = path.join(__dirname, '../dist/config/env.js');
const authPath = path.join(__dirname, '../dist/middleware/auth.js');

test('license date includes the last millisecond in Beijing and invalid dates fail startup', () => {
  const command = `const e = require(${JSON.stringify(envPath)}); process.stdout.write(JSON.stringify([
    e.isLicenseExpired(Date.parse('2027-01-31T15:59:59.999Z')),
    e.isLicenseExpired(Date.parse('2027-01-31T16:00:00.000Z'))
  ]))`;
  assert.deepEqual(JSON.parse(execFileSync(process.execPath, ['-e', command], { env })), [false, true]);
  const invalid = spawnSync(process.execPath, ['-e', command], {
    env: { ...env, LICENSE_EXPIRES_AT: '2027-02-29' },
    encoding: 'utf8',
  });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /LICENSE_EXPIRES_AT/);
});

test('Cookie policy supports auto and both explicit overrides', () => {
  const command = `const a = require(${JSON.stringify(authPath)}); process.stdout.write(JSON.stringify(
    [false, true].map((secure) => a.sessionCookieOptions({ secure }).secure)
  ))`;
  const modes = [
    ['auto', [false, true]],
    ['true', [true, true]],
    ['false', [false, false]],
  ];
  for (const [mode, expected] of modes) {
    const result = execFileSync(process.execPath, ['-e', command], { env: { ...env, COOKIE_SECURE: mode } });
    assert.deepEqual(JSON.parse(result), expected);
  }
});

function listen(server, t) {
  server.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return once(server, 'listening').then(() => `http://127.0.0.1:${server.address().port}`);
}

test('protected API, trusted proxy, catalog pricing, and model retries work together', async (t) => {
  const product = require('../data/catalog.json')[0];
  const quoteCalls = [];
  const scriptResult = {
    wechatReply: '这是经过审核的一段销售话术。',
    alternativeReply: '我们可以提供另外一个可行方案。',
    subtextAnalysis: '客户可能希望先核对交付范围。',
    nextStepGuide: '建议先了解对方的时间安排。',
    avoidTip: '请避免随意承诺。',
  };
  const upstream = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks));
    res.setHeader('Content-Type', 'application/json');
    if (body.model === 'script-test') {
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(scriptResult) } }] }));
      return;
    }

    quoteCalls.push(body);
    if (body.response_format) {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: { message: 'response_format is unsupported', param: 'response_format' } }));
      return;
    }

    const operation = quoteCalls.length === 2
      ? { type: 'add_or_update_item', productId: 'ID-outside-catalog', quantity: 1 }
      : { type: 'add_or_update_item', productId: product.id, quantity: 2, wholesalePrice: 0 };
    const result = { reply: '按目录准备了两件设备。', operations: [operation] };
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(result) } }] }));
  });
  const upstreamUrl = await listen(upstream, t);
  Object.assign(process.env, env, { LLM_BASE_URL: upstreamUrl + '/v1' });

  const { envConfig } = require('../dist/config/env');
  envConfig.licenseExpiresTimestamp = Date.now() + 60_000;
  const { createApp } = require('../dist/app');
  const appUrl = await listen(createServer(createApp()), t);
  const get = (endpoint, headers) => fetch(appUrl + '/api' + endpoint, { headers });
  const post = (endpoint, body, headers) => fetch(appUrl + '/api' + endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

  assert.equal((await get('/health')).status, 200);
  const publicConfig = await (await get('/config/public')).json();
  assert.deepEqual(Object.keys(publicConfig.tenant).sort(), ['companyName', 'englishBadge', 'headerSubtitle', 'shortBrandName']);
  assert.equal((await get('/catalog')).status, 401);
  assert.equal((await get('/auth/me')).status, 401);
  assert.equal((await post('/agent/quote', {})).status, 401);
  assert.equal((await post('/agent/script', {})).status, 401);
  assert.equal((await post('/auth/logout', {})).status, 200);
  assert.equal((await get('/catalog', { Cookie: 'hq_session=invalid' })).status, 401);
  assert.equal((await post('/auth/login', { accessCode }, { Origin: 'https://unrelated.example' })).status, 403);

  for (let attempt = 0; attempt < 12; attempt++) {
    const failed = await post('/auth/login', { accessCode: 'incorrect' }, { 'X-Forwarded-For': '192.0.2.1' });
    assert.equal(failed.status, 401);
  }
  assert.equal((await post('/auth/login', { accessCode }, { 'X-Forwarded-For': '192.0.2.1' })).status, 429);

  const httpLogin = await post('/auth/login', { accessCode }, { 'X-Forwarded-For': '192.0.2.2' });
  assert.equal(httpLogin.status, 200);
  assert.match(httpLogin.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/i);
  assert.doesNotMatch(httpLogin.headers.get('set-cookie'), /; Secure/i);

  const httpsHeaders = { 'X-Forwarded-For': '192.0.2.2', 'X-Forwarded-Proto': 'https' };
  const httpsLogin = await post('/auth/login', { accessCode }, httpsHeaders);
  assert.equal(httpsLogin.status, 200);
  assert.match(httpsLogin.headers.get('set-cookie'), /; Secure/i);
  const cookie = httpsLogin.headers.get('set-cookie').split(';')[0];
  const authHeaders = { ...httpsHeaders, Cookie: cookie };
  assert.equal((await get('/auth/me', authHeaders)).status, 200);
  const catalog = await get('/catalog', authHeaders);
  assert.equal(catalog.headers.get('cache-control'), 'no-store');
  assert.equal((await catalog.json()).items[0].wholesalePrice, product.wholesalePrice);

  const request = {
    message: '添加两件设备',
    currentQuote: { items: [], globalMarkupPercent: 115, taxRate: 0, isRounded: false },
  };
  const quote = await post('/agent/quote', request, authHeaders);
  assert.equal(quote.status, 200);
  const operations = (await quote.json()).operations;
  assert.equal(operations[0].catalogItem.wholesalePrice, product.wholesalePrice);
  assert.equal(operations[0].productId, product.id);
  assert.deepEqual(quoteCalls.map((entry) => entry.response_format?.type), ['json_object', undefined, undefined]);
  assert.ok(quoteCalls.every((entry) => !JSON.stringify(entry.messages).includes('wholesalePrice')));

  const script = await post('/agent/script', { customerMessage: '客户想确认交付时间' }, authHeaders);
  assert.equal(script.status, 200);
  assert.equal((await script.json()).wechatReply, scriptResult.wechatReply);

  envConfig.licenseExpiresTimestamp = Date.now() - 1;
  for (const endpoint of ['/auth/me', '/catalog']) {
    const expired = await get(endpoint, authHeaders);
    assert.equal(expired.status, 403);
    assert.equal((await expired.json()).error.code, 'LICENSE_EXPIRED');
  }
  assert.equal((await post('/agent/quote', request, authHeaders)).status, 403);
  assert.equal((await post('/agent/script', {}, authHeaders)).status, 403);
  const logout = await post('/auth/logout', {}, authHeaders);
  assert.equal(logout.status, 200);
  assert.match(logout.headers.get('set-cookie'), /; Secure/i);
  assert.match(logout.headers.get('set-cookie'), /Expires=Thu, 01 Jan 1970/i);
});
