import { randomUUID } from 'node:crypto';
import OpenAI from 'openai';
import { ZodType } from 'zod';
import { envConfig, LlmEndpointConfig } from '../config/env';
import { AppServiceError } from '../middleware/errorHandler';

export type AgentRole = 'quote' | 'script';

export interface LlmCallMeta {
  modelUsed: string;
  isFallback: boolean;
  latencyMs: number;
}

export interface StructuredLlmResult<T> {
  data: T;
  meta: LlmCallMeta;
}

/**
 * 健壮的 JSON 提取器：自动剥离推理模型 <think> 标签、Markdown ```json 代码块及首尾杂音
 */
export function extractJsonObjectString(rawText: string): string {
  let cleaned = rawText.trim().replace(/^(?:<think>[\s\S]*?<\/think>\s*)+/i, '');

  // Extract from ```json ... ``` fence if present
  const fenceMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*)```\s*$/i);
  if (fenceMatch && fenceMatch[1]) {
    cleaned = fenceMatch[1].trim();
  }

  const firstBrace = cleaned.indexOf('{');
  if (firstBrace === -1) {
    throw new Error('模型输出中未找到 JSON 对象起始大括号');
  }

  // Find matching outermost closing brace respecting string literals
  let depth = 0;
  let inString = false;
  let escapeNext = false;
  for (let i = firstBrace; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (escapeNext) {
      escapeNext = false;
      continue;
    }
    if (ch === '\\' && inString) {
      escapeNext = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (!inString) {
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          return cleaned.slice(firstBrace, i + 1);
        }
      }
    }
  }

  throw new Error('模型输出的 JSON 对象大括号未闭合');
}

function rejectsJsonMode(error: unknown): boolean {
  if (!(error instanceof OpenAI.APIError) || ![400, 422].includes(error.status ?? 0)) return false;
  return String(error.code) === '400006' || error.param === 'response_format' ||
    /response[ _-]?format|json[ _-]?object|json mode/i.test(error.message);
}

function parseModelOutput<T>(content: string | null | undefined, schema: ZodType<T>): { data: T } | { reason: string } {
  if (typeof content !== 'string') return { reason: 'empty_output' };
  if (content.length > 100_000) return { reason: 'output_too_large' };
  if (!content.trim()) return { reason: 'empty_output' };

  let value: unknown;
  try {
    value = JSON.parse(extractJsonObjectString(content));
  } catch {
    return { reason: 'invalid_json' };
  }

  const result = schema.safeParse(value);
  return result.success ? { data: result.data } : { reason: 'schema_mismatch' };
}

function logIdentifier(value: unknown): string | undefined {
  const identifier = typeof value === 'number' ? String(value) : value;
  return typeof identifier === 'string' && /^[\w.:-]{1,128}$/.test(identifier) ? identifier : undefined;
}

function describeRequestFailure(error: unknown, signal: AbortSignal) {
  if (signal.aborted || error instanceof OpenAI.APIConnectionTimeoutError) return { reason: 'timeout' };
  if (error instanceof OpenAI.APIConnectionError) return { reason: 'connection_error' };
  if (error instanceof OpenAI.APIError) {
    const body = error.error as { request_id?: unknown } | undefined;
    return {
      reason: 'upstream_http_error',
      status: error.status,
      upstreamCode: logIdentifier(error.code),
      upstreamRequestId: logIdentifier(body?.request_id) ?? logIdentifier(error.requestID),
    };
  }
  return { reason: error instanceof SyntaxError ? 'invalid_api_response' : 'unexpected_error' };
}

async function callSingleEndpointWithSelfHeal<T>(params: {
  endpoint: LlmEndpointConfig;
  role: AgentRole;
  isFallback: boolean;
  callId: string;
  messages: OpenAI.Chat.ChatCompletionMessageParam[];
  temperature: number;
  schema: ZodType<T>;
  signal: AbortSignal;
  clientSignal?: AbortSignal;
}): Promise<{ data: T } | null> {
  const { endpoint, role, isFallback, callId, messages, temperature, schema, signal, clientSignal } = params;
  const url = new URL(endpoint.baseURL);
  const disableThinking = role === 'script' && endpoint.model === 'hy4' &&
    url.origin === 'https://tokenhub.tencentmaas.com' && /^\/v1\/?$/.test(url.pathname);
  const logContext = {
    callId, role, route: isFallback ? 'fallback' : 'primary', provider: url.hostname, model: endpoint.model,
  };

  const client = new OpenAI({
    baseURL: endpoint.baseURL,
    apiKey: endpoint.apiKey,
    timeout: envConfig.llmTimeoutMs,
    maxRetries: 0,
    logLevel: 'off',
    fetchOptions: { redirect: 'error' },
  });
  let useJsonMode = true;
  let requestMessages = messages;
  let attempt = 0;

  while (!signal.aborted) {
    attempt++;
    const startedAt = Date.now();
    let completion;
    try {
      completion = await client.chat.completions.create({
        model: endpoint.model,
        messages: requestMessages,
        temperature,
        ...(disableThinking ? { thinking: { type: 'disabled' } } : {}),
        ...(useJsonMode ? { response_format: { type: 'json_object' as const } } : {}),
      }, { signal });
    } catch (error) {
      clientSignal?.throwIfAborted();
      const retryWithoutJsonMode = !signal.aborted && useJsonMode && rejectsJsonMode(error);
      console.warn('[LLM]', JSON.stringify({
        ...logContext, attempt, latencyMs: Date.now() - startedAt,
        ...describeRequestFailure(error, signal),
        action: retryWithoutJsonMode ? 'retry_without_json_mode' : 'endpoint_failed',
      }));
      if (!retryWithoutJsonMode) return null;
      useJsonMode = false;
      continue;
    }

    clientSignal?.throwIfAborted();
    const choice = completion?.choices?.[0];
    const result = parseModelOutput(choice?.message?.content, schema);
    if ('data' in result) return { data: result.data };

    const retryOutput = requestMessages === messages && !signal.aborted;
    console.warn('[LLM]', JSON.stringify({
      ...logContext, attempt, latencyMs: Date.now() - startedAt,
      reason: result.reason, finishReason: logIdentifier(choice?.finish_reason),
      upstreamRequestId: logIdentifier(completion?._request_id),
      completionId: logIdentifier(completion?.id),
      action: retryOutput ? 'retry_output' : 'endpoint_failed',
    }));
    if (!retryOutput) return null;
    const correction = '上一次回复未通过 JSON 校验。请重新回答原问题，仅输出符合字段要求的 JSON 对象';
    requestMessages = [...messages, {
      role: 'user',
      content: role === 'quote' ? `${correction}，商品 ID 必须来自目录。` : `${correction}。`,
    }];
  }
  return null;
}

/**
 * 多模型路由器：支持配单主力、话术主力分离 + 自动故障转移至备用容灾模型
 */
export async function invokeStructuredLlm<T>(params: {
  role: AgentRole;
  messages: OpenAI.Chat.ChatCompletionMessageParam[];
  temperature: number;
  schema: ZodType<T>;
  signal?: AbortSignal;
}): Promise<StructuredLlmResult<T>> {
  const clientSignal = params.signal;
  clientSignal?.throwIfAborted();
  const primary = params.role === 'quote' ? envConfig.quoteLlm : envConfig.scriptLlm;
  const fallback = envConfig.fallbackLlm;
  const duplicateFallback = fallback?.model === primary.model && fallback.apiKey === primary.apiKey &&
    fallback.baseURL.replace(/\/$/, '') === primary.baseURL.replace(/\/$/, '');
  const endpoints = [primary, duplicateFallback ? null : fallback]
    .filter((endpoint): endpoint is LlmEndpointConfig => Boolean(endpoint?.apiKey));

  if (endpoints.length === 0) {
    throw new AppServiceError(
      503,
      'LLM_NOT_CONFIGURED',
      '服务端尚未配置大模型 API Key（请在服务器 .env 文件中填写 LLM_API_KEY 后重启容器）。'
    );
  }

  const callId = randomUUID();
  const startMs = Date.now();
  const isScript = params.role === 'script';
  const totalTimeoutMs = isScript ? envConfig.llmTimeoutMs : 300_000;
  const deadline = AbortSignal.timeout(totalTimeoutMs);
  const totalSignal = clientSignal ? AbortSignal.any([deadline, clientSignal]) : deadline;
  for (const endpoint of endpoints) {
    const isFallback = endpoint === fallback;
    if (totalSignal.aborted) break;
    // Reserve one third of the script deadline for the fallback, even if the primary stalls.
    const signal = isScript && !isFallback && endpoints.length > 1
      ? AbortSignal.any([totalSignal, AbortSignal.timeout(Math.floor(totalTimeoutMs * 2 / 3))])
      : totalSignal;
    const result = await callSingleEndpointWithSelfHeal({ ...params, endpoint, isFallback, callId, signal, clientSignal });
    if (!result) continue;

    const meta = { modelUsed: endpoint.model, isFallback, latencyMs: Date.now() - startMs };
    if (isFallback) console.info('[LLM]', JSON.stringify({ callId, role: params.role, event: 'fallback_succeeded', ...meta }));
    return { data: result.data, meta };
  }
  clientSignal?.throwIfAborted();
  throw new AppServiceError(502, 'LLM_UPSTREAM_ERROR', '智能引擎响应超时或上游大模型服务繁忙，请稍后重试。');
}
