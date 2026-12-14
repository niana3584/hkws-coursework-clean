const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createServer, request } = require('node:http');
const { once } = require('node:events');
const { readFileSync, mkdtempSync, mkdirSync, readdirSync, utimesSync, writeFileSync, existsSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const XLSX = require('xlsx');

const bind = async (server) => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
};

test('multimodal uploads retain JSON contracts, use mock recognition, and clean temporary files', async (context) => {
  const received = [];
  let unblockPhase;
  let signalPhase;
  const enteredProcessing = new Promise((resolve) => { signalPhase = resolve; });
  const phaseGate = new Promise((resolve) => { unblockPhase = resolve; });
  const provider = createServer(async (req, res) => {
    const parts = [];
    for await (const data of req) parts.push(data);
    const body = JSON.parse(Buffer.concat(parts));
    received.push(body);
    const content = JSON.stringify(body);
    if (content.includes('STALL-ATTACHMENT') || content.includes('U1RBTEwtQVVESU8=')) return;
    if (content.includes('PHASE-SAMPLE')) { signalPhase(); await phaseGate; }
    res.setHeader('Content-Type', 'application/json');
    if (req.url.endsWith('/generation')) {
      const text = body.model.includes('asr') ? '录音说需要三台设备' : '客户希望确认六个出入口';
      res.end(JSON.stringify({ output: { choices: [{ message: { content: [{ text }] } }] } }));
      return;
    }
    const result = body.model === 'quote-local' ? { reply: '已核对附件和报价资料。' } : {
      wechatReply: '您好，我们可以根据实际范围安排。', alternativeReply: '先确认点位再给您方案建议。',
      subtextAnalysis: '客户正在比较可交付的范围。', nextStepGuide: '确认点位和工期后再报价。', avoidTip: '现场未确认前避免承诺。',
    };
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(result) }, finish_reason: 'stop' }] }));
  });
  const upstream = await bind(provider);
  context.after(() => { provider.closeAllConnections(); provider.close(); });
  const temporary = mkdtempSync(path.join(tmpdir(), 'quote-attachments-test-'));
  Object.assign(process.env, {
    NODE_ENV: 'test', APP_ACCESS_CODE: 'OnlyForTest2026!', SESSION_SECRET: 'only-for-local-upload-tests-032-never-production',
    LICENSE_EXPIRES_AT: '', COOKIE_SECURE: 'false', LLM_BASE_URL: `${upstream}/v1`, LLM_API_KEY: 'local-mock-key',
    LLM_QUOTE_MODEL: 'quote-local', LLM_SCRIPT_MODEL: 'script-local', DASHSCOPE_MULTIMODAL_BASE_URL: `${upstream}/api/v1`,
    DASHSCOPE_MULTIMODAL_API_KEY: 'local-recognition-key', ATTACHMENT_TMP_DIR: temporary,
  });
  const { createApp } = require('../dist/app.js');
  const app = createServer(createApp());
  const origin = await bind(app);
  context.after(() => { app.closeAllConnections(); app.close(); });

  const login = await fetch(`${origin}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accessCode: process.env.APP_ACCESS_CODE }) });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const quote = { message: '核对附件', currentQuote: { items: [], globalMarkupPercent: 115, taxRate: 0, isRounded: false } };
  const send = (agent, files, payload = quote) => {
    const data = new FormData();
    data.set('payload', JSON.stringify(payload));
    for (const [name, bytes] of files) data.append('files', new Blob([bytes]), name);
    return fetch(`${origin}/api/agent/${agent}`, { method: 'POST', body: data, headers: { cookie } });
  };
  const empty = async () => {
    for (let index = 0; index < 30 && readdirSync(temporary).length; index++) await new Promise((resolve) => setTimeout(resolve, 30));
    assert.deepEqual(readdirSync(temporary), []);
  };
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['工作簿证明', '点位9']]), '样表');
  const sheet = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx', bookSST: true });
  const binary = XLSX.write(workbook, { type: 'buffer', bookType: 'biff8' });
  const photos = path.join(__dirname, '../../public/catalog-images');
  const image = readFileSync(path.join(photos, readdirSync(photos)[0]));

  let resp = await send('quote', [['测试目录.xlsx', sheet], ['测试文件.md', '第三处点位'], ['示例.jpg', image]]);
  assert.equal(resp.status, 200, await resp.text());
  const composed = JSON.stringify(received.findLast((call) => call.model === 'quote-local'));
  assert(composed.includes('工作簿证明') && composed.includes('第三处点位') && composed.includes('六个出入口') && composed.includes('测试目录.xlsx'));
  await empty();
  resp = await send('quote', [['旧格式.xls', binary], ['文本.csv', '型号,数量\nTEST,2']]);
  assert.equal(resp.status, 200, await resp.text());
  await empty();

  const script = { customerMessage: '核对对话截图' };
  resp = await send('script', [['客户截图.jpg', image]], script);
  assert.equal(resp.status, 200, await resp.text());
  assert(JSON.stringify(received).includes('区分客户和销售双方'));
  await empty();
  resp = await send('script', [['不支持.pdf', 'not a PDF']], script);
  assert.equal(resp.status, 415);
  await empty();
  const wav = Buffer.alloc(44 + 16_000);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(16000, 40);
  resp = await send('script', [['语音.wav', wav]], script);
  assert.equal(resp.status, 200, await resp.text());
  assert(JSON.stringify(received).includes('录音说需要三台设备'));
  await empty();

  const transcribe = (bytes, { filename = 'voice.wav', type = 'audio/wav', authorized = true } = {}) => {
    const data = new FormData();
    data.set('audio', new Blob([bytes], { type }), filename);
    return fetch(`${origin}/api/multimodal/transcribe`, { method: 'POST', body: data, headers: authorized ? { cookie } : {} });
  };
  assert.equal((await transcribe(wav, { authorized: false })).status, 401);
  resp = await transcribe(wav, { filename: 'voice.txt', type: 'text/plain' });
  assert.equal(resp.status, 415);
  await empty();
  resp = await transcribe(Buffer.alloc(20 * 1024 * 1024 + 1));
  assert.equal(resp.status, 413, await resp.text());
  await empty();
  resp = await transcribe(wav);
  assert.equal(resp.status, 200);
  const transcription = await resp.json();
  assert.equal(transcription.text, '录音说需要三台设备');
  assert.equal(transcription.modelUsed, 'qwen3-asr-flash');
  assert(Number.isInteger(transcription.durationMs) && transcription.durationMs >= 0);
  await empty();

  const voiceTimeout = AbortSignal.timeout;
  AbortSignal.timeout = (milliseconds) => voiceTimeout(milliseconds === 30_000 ? 200 : milliseconds);
  try {
    resp = await transcribe('STALL-AUDIO');
    assert.equal(resp.status, 504);
    assert.equal((await resp.json()).error.code, 'TRANSCRIBE_TIMEOUT');
    await empty();
  } finally { AbortSignal.timeout = voiceTimeout; }

  const phaseId = '0123456789abcdef0123456789abcdef';
  const readPhase = async () => (await fetch(`${origin}/api/agent/upload-phase/${phaseId}`, { headers: { cookie } })).json();
  const head = `--phase\r\nContent-Disposition: form-data; name="payload"\r\n\r\n${JSON.stringify(quote)}\r\n--phase\r\nContent-Disposition: form-data; name="files"; filename="phase.txt"\r\nContent-Type: text/plain\r\n\r\nPHASE-`;
  const tail = 'SAMPLE\r\n--phase--\r\n';
  let stream;
  const uploaded = new Promise((resolve, reject) => {
    stream = request(`${origin}/api/agent/quote`, { method: 'POST', headers: { cookie, 'X-Agent-Upload-Id': phaseId,
      'Content-Type': 'multipart/form-data; boundary=phase', 'Content-Length': Buffer.byteLength(head + tail) } }, (res) => { res.resume(); resolve(res.statusCode); });
    stream.on('error', reject);
    stream.write(head);
  });
  const nativeTimeout = AbortSignal.timeout;
  AbortSignal.timeout = (milliseconds) => nativeTimeout(milliseconds === 120_000 ? 300 : milliseconds);
  try {
    await new Promise((resolve) => setTimeout(resolve, 420));
    assert.deepEqual(await readPhase(), { processing: false });
    const busy = await send('quote', [['第二个.txt', '试传']]);
    assert.equal(busy.status, 429);
    stream.end(tail);
    await enteredProcessing;
    assert.equal((await readPhase()).processing, true);
    unblockPhase();
    assert.equal(await uploaded, 200);
    await empty();
    resp = await send('quote', [['超时附件.txt', 'STALL-ATTACHMENT']]);
    assert.equal(resp.status, 504);
    assert.equal((await resp.json()).error.code, 'AGENT_TIMEOUT');
    await empty();
  } finally { AbortSignal.timeout = nativeTimeout; if (!stream.writableEnded) stream.destroy(); unblockPhase(); }

  resp = await send('quote', [['超过20MB.xlsx', Buffer.alloc(20 * 1024 * 1024 + 1)]]);
  assert.equal(resp.status, 413);
  assert.equal((await resp.json()).error.code, 'OFFICE_FILE_TOO_LARGE');
  await empty();

  const { cleanupExpiredUploads, MAX_UPLOAD } = require('../dist/middleware/agentUpload.js');
  assert.equal(MAX_UPLOAD, 50 * 1024 * 1024);
  const old = path.join(temporary, 'request-old');
  const fresh = path.join(temporary, 'request-fresh');
  mkdirSync(old);
  mkdirSync(fresh);
  writeFileSync(path.join(old, 'residual'), 'old');
  const time = new Date(Date.now() - 11 * 60_000);
  utimesSync(old, time, time);
  await cleanupExpiredUploads();
  assert(!existsSync(old) && existsSync(fresh));

  const parser = require('../dist/services/attachmentDocuments.js');
  const original = parser.runExtractor;
  parser.runExtractor = async (tool, args) => {
    if (/pdftotext/.test(tool)) return '';
    if (/pdfinfo/.test(tool)) return 'Pages:          22\n';
    if (/pdftoppm/.test(tool)) {
      assert.equal(args[args.indexOf('-l') + 1], '15');
      writeFileSync(args.at(-1) + '-01.jpg', image);
      return '';
    }
    throw new Error(`Unexpected extractor ${tool}`);
  };
  try {
    resp = await send('quote', [['扫描样本.pdf', '%PDF-mocked']]);
    assert.equal(resp.status, 200);
    const result = await resp.json();
    assert.match(result.attachmentNotices[0], /共 22 页.*只识别前 15 页/);
  } finally { parser.runExtractor = original; }
});
