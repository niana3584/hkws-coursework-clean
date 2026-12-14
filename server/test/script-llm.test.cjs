const assert = require('node:assert/strict');
const { test } = require('node:test');
const { z } = require('zod');

Object.assign(process.env, {
  NODE_ENV: 'test',
  APP_ACCESS_CODE: 'local-test-access',
  SESSION_SECRET: 'local-test-session-secret-32-characters',
  LLM_BASE_URL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  LLM_API_KEY: 'local-test-qwen-key',
  LLM_QUOTE_MODEL: 'qwen4-max',
  LLM_SCRIPT_MODEL: 'hy4',
  SCRIPT_LLM_BASE_URL: 'https://tokenhub.tencentmaas.com/v1/',
  SCRIPT_LLM_API_KEY: 'local-test-hy4-key',
  FALLBACK_LLM_BASE_URL: '',
  FALLBACK_LLM_API_KEY: '',
  FALLBACK_LLM_MODEL: 'qwen4-max',
  LLM_TIMEOUT_MS: '90000',
});

const { envConfig } = require('../dist/config/env');
const { invokeStructuredLlm } = require('../dist/services/llmClient');
const { runScriptAgent } = require('../dist/services/scriptAgentService');

const scene = { customerMessage: '示例小区物业说，别家道闸报价低一些。' };
const script = {
  wechatReply: '您发我配置那页就行，我对一下安装和维保是不是都算进去了。',
  alternativeReply: '要是这次预算得卡紧，我们可以先把进出最频繁的门口列出来。',
  subtextAnalysis: '物业可能需要拿两份报价做同口径对比。',
  nextStepGuide: '请物业发对方报价的配置和服务页。',
  avoidTip: '还没核对清单就承诺降价。',
};

function stubUpstream(t, respond) {
  const calls = [];
  const warnings = [];
  const info = [];
  const originalConfig = { ...envConfig };
  t.after(() => Object.assign(envConfig, originalConfig));
  t.mock.method(console, 'warn', (_prefix, data) => warnings.push(JSON.parse(data)));
  t.mock.method(console, 'info', (_prefix, data) => info.push(JSON.parse(data)));
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const call = { url: new URL(url), body: JSON.parse(init.body), signal: init.signal };
    calls.push(call);
    return respond(call, calls.length);
  });
  return { calls, warnings, info };
}

function completion(content = JSON.stringify(script), finishReason = 'stop') {
  return Response.json({ id: 'test-completion', choices: [{ finish_reason: finishReason, message: { content } }] }, {
    headers: { 'x-request-id': 'test-request' },
  });
}

test('a disconnected caller cancels the upstream request without using the fallback', async (t) => {
  const controller = new AbortController();
  let upstreamStarted;
  const started = new Promise((resolve) => { upstreamStarted = resolve; });
  const { calls, warnings } = stubUpstream(t, ({ signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    upstreamStarted();
  }));
  const response = runScriptAgent(scene, controller.signal);
  await started;
  controller.abort();
  await assert.rejects(response, { name: 'AbortError' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].signal.aborted, true);
  assert.equal(warnings.length, 0);
});

test('only official TokenHub hy4 script requests disable thinking', async (t) => {
  const { calls, warnings } = stubUpstream(t, () => completion());
  const { meta, ...result } = await runScriptAgent(scene);
  assert.deepEqual(result, script);
  assert.equal(meta.modelUsed, 'hy4');
  assert.equal(meta.isFallback, false);
  assert.equal(calls[0].url.href, 'https://tokenhub.tencentmaas.com/v1/chat/completions');
  assert.deepEqual(calls[0].body.thinking, { type: 'disabled' });
  assert.match(calls[0].body.messages[0].content, /能一句答清就一句/);
  assert.match(calls[0].body.messages[0].content, /企业背景中的典型服务能力不得直接写成本单承诺/);

  const quoteRequest = { role: 'quote', messages: [], temperature: 0, schema: z.object({ wechatReply: z.string() }) };
  envConfig.quoteLlm = envConfig.scriptLlm;
  await invokeStructuredLlm(quoteRequest);
  envConfig.scriptLlm = { ...envConfig.scriptLlm, baseURL: 'https://other-provider.example/v1' };
  await runScriptAgent(scene);
  assert.ok(calls.slice(1).every(({ body }) => !('thinking' in body)));
  assert.equal(warnings.length, 0);
});

test('format rejection and invalid output each get one retry before a correlated fallback', async (t) => {
  const { calls, warnings, info } = stubUpstream(t, ({ body }, attempt) => {
    switch (attempt) {
      case 1:
        return Response.json({ error: { code: 400006, request_id: 'req-format', message: scene.customerMessage } }, { status: 400 });
      case 2:
        return completion('{"wechatReply":', 'length');
      case 3:
        return completion('{"wechatReply":"模型漏掉其他字段"}');
      default:
        assert.equal(body.model, 'qwen4-max');
        return completion();
    }
  });

  const result = await runScriptAgent(scene);
  assert.equal(result.meta.isFallback, true);
  assert.equal(result.meta.modelUsed, 'qwen4-max');
  assert.deepEqual(calls.map(({ body }) => body.response_format?.type), ['json_object', undefined, undefined, 'json_object']);
  assert.ok(calls.slice(0, 3).every(({ body }) => body.thinking?.type === 'disabled'));
  assert.equal(calls[3].body.thinking, undefined);
  assert.doesNotMatch(calls[2].body.messages.at(-1).content, /商品 ID/);
  assert.equal(calls[3].body.messages.length, calls[0].body.messages.length);

  assert.deepEqual(warnings.map(({ reason, action }) => [reason, action]), [
    ['upstream_http_error', 'retry_without_json_mode'],
    ['invalid_json', 'retry_output'],
    ['schema_mismatch', 'endpoint_failed'],
  ]);
  assert.equal(warnings[0].upstreamCode, '400006');
  assert.equal(warnings[0].upstreamRequestId, 'req-format');
  assert.equal(warnings[1].finishReason, 'length');
  assert.equal(warnings[1].upstreamRequestId, 'test-request');
  assert.equal(info[0].event, 'fallback_succeeded');
  assert.ok(warnings.every(({ callId }) => callId === info[0].callId));
  assert.doesNotMatch(JSON.stringify(warnings), /示例小区|模型漏掉其他字段|local-test-hy4-key/);
});

test('rate limits switch directly and identical endpoints do not fail over', async (t) => {
  const { calls, warnings } = stubUpstream(t, ({ body }) => body.model === 'hy4'
    ? Response.json({ error: { code: 429001 } }, { status: 429, headers: { 'x-request-id': 'req-limit' } })
    : completion());

  assert.equal((await runScriptAgent(scene)).meta.isFallback, true);
  assert.deepEqual(calls.map(({ body }) => body.model), ['hy4', 'qwen4-max']);
  assert.equal(warnings[0].upstreamCode, '429001');
  assert.equal(warnings[0].upstreamRequestId, 'req-limit');

  envConfig.fallbackLlm = { ...envConfig.scriptLlm, baseURL: 'https://tokenhub.tencentmaas.com/v1' };
  await assert.rejects(runScriptAgent(scene), { code: 'LLM_UPSTREAM_ERROR', statusCode: 502 });
  assert.equal(calls.length, 3);
});

test('a stalled response body during repair leaves time for the fallback', async (t) => {
  const timeout = AbortSignal.timeout;
  const budgets = [];
  t.mock.method(AbortSignal, 'timeout', (ms) => {
    budgets.push(ms);
    return timeout(ms);
  });
  const { calls, warnings } = stubUpstream(t, ({ signal }, attempt) => {
    if (attempt === 1) return completion(null);
    if (attempt === 3) return completion();
    const body = new ReadableStream({
      start(controller) {
        signal.addEventListener('abort', () => controller.error(signal.reason), { once: true });
      },
    });
    return new Response(body, { headers: { 'content-type': 'application/json' } });
  });
  envConfig.llmTimeoutMs = 1200;

  assert.equal((await runScriptAgent(scene)).meta.isFallback, true);
  assert.deepEqual(budgets, [1200, 800]);
  assert.deepEqual(warnings.map(({ reason }) => reason), ['empty_output', 'timeout']);
  assert.deepEqual(calls.map(({ body }) => body.model), ['hy4', 'hy4', 'qwen4-max']);
  assert.equal(calls[1].signal.aborted, true);
  assert.equal(calls[2].signal.aborted, false);
});

test('when both providers stall, fallback stops at the original script deadline', async (t) => {
  const deadlines = new Map();
  t.mock.method(AbortSignal, 'timeout', (ms) => {
    const controller = new AbortController();
    deadlines.set(ms, controller);
    return controller.signal;
  });
  const { calls, warnings } = stubUpstream(t, ({ body, signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    deadlines.get(body.model === 'hy4' ? 60_000 : 90_000).abort();
  }));

  await assert.rejects(runScriptAgent(scene), { code: 'LLM_UPSTREAM_ERROR', statusCode: 502 });
  assert.deepEqual([...deadlines.keys()], [90_000, 60_000]);
  assert.equal(calls.length, 2);
  assert.deepEqual(warnings.map(({ route, reason }) => [route, reason]), [
    ['primary', 'timeout'], ['fallback', 'timeout'],
  ]);
});
