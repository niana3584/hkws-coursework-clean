import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { z } from 'zod';

const serverRoot = path.resolve(__dirname, '../..');
const envCandidates = [path.resolve(serverRoot, '../.env'), path.join(serverRoot, '.env')];
for (const envPath of envCandidates) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
    break;
  }
}

function parseLicenseExpiry(value: string): number | null {
  if (!value) return null;
  const calendarDate = value.slice(0, 10);
  const midnight = new Date(`${calendarDate}T00:00:00Z`);
  const validDay =
    /^\d{4}-\d{2}-\d{2}$/.test(calendarDate) &&
    Number.isFinite(midnight.getTime()) &&
    midnight.toISOString().slice(0, 10) === calendarDate;
  if (!validDay) return NaN;
  if (value === calendarDate) return Date.parse(`${calendarDate}T23:59:59.999+08:00`) + 1;
  if (!z.string().datetime({ offset: true }).safeParse(value).success) return NaN;
  return Date.parse(value);
}

const rawEnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('production'),

  APP_ACCESS_CODE: z
    .string({ error: '缺少必填项 APP_ACCESS_CODE（内部访问口令）' })
    .trim()
    .min(4, 'APP_ACCESS_CODE（内部访问口令）长度至少需 4 位字符')
    .max(128, 'APP_ACCESS_CODE（内部访问口令）长度不能超过 128 位字符'),

  SESSION_SECRET: z
    .string({ error: '缺少必填项 SESSION_SECRET（会话签名密钥）' })
    .trim()
    .min(32, 'SESSION_SECRET 长度至少需要 32 位随机字符以保障签名安全'),

  ALLOWED_ORIGINS: z.string().optional().default(''),
  COOKIE_SECURE: z.enum(['auto', 'true', 'false']).default('auto'),

  VENDOR_BRAND_NAME: z.string().trim().min(1).default('课程演示'),
  VENDOR_CONTACT: z.string().trim().optional().default(''),
  LICENSE_EDITION: z.string().trim().optional().default('课程作业'),
  LICENSE_EXPIRES_AT: z
    .string()
    .trim()
    .optional()
    .default('')
    .refine((value) => !Number.isNaN(parseLicenseExpiry(value)), {
      message: 'LICENSE_EXPIRES_AT 必须是有效的 YYYY-MM-DD 日期或包含时区的 ISO 时间',
    }),

  LLM_BASE_URL: z.string().trim().url('LLM_BASE_URL 必须是合法的 URL').default('https://api.example.invalid/v1'),
  LLM_API_KEY: z.string().trim().optional().default(''),
  LLM_QUOTE_MODEL: z.string().trim().min(1).default('demo-model'),
  LLM_SCRIPT_MODEL: z.string().trim().optional().default(''),

  SCRIPT_LLM_BASE_URL: z.string().trim().optional().default(''),
  SCRIPT_LLM_API_KEY: z.string().trim().optional().default(''),

  FALLBACK_LLM_BASE_URL: z.string().trim().optional().default(''),
  FALLBACK_LLM_API_KEY: z.string().trim().optional().default(''),
  FALLBACK_LLM_MODEL: z.string().trim().optional().default(''),

  LLM_TIMEOUT_MS: z.coerce.number().int().min(5000).max(300000).default(90000),
  RATE_LIMIT_AI_PER_HOUR: z.coerce.number().int().min(1).max(10000).default(60),
}).superRefine((values, ctx) => {
  if (values.NODE_ENV === 'production' && values.APP_ACCESS_CODE.length < 12) {
    ctx.addIssue({ code: 'custom', path: ['APP_ACCESS_CODE'], message: '生产环境访问口令至少需要 12 位字符' });
  }

  const primary = URL.canParse(values.LLM_BASE_URL) ? new URL(values.LLM_BASE_URL) : null;
  const endpoints = [
    ['LLM_BASE_URL', values.LLM_BASE_URL, 'LLM_API_KEY', values.LLM_API_KEY],
    ['SCRIPT_LLM_BASE_URL', values.SCRIPT_LLM_BASE_URL, 'SCRIPT_LLM_API_KEY', values.SCRIPT_LLM_API_KEY],
    ['FALLBACK_LLM_BASE_URL', values.FALLBACK_LLM_BASE_URL, 'FALLBACK_LLM_API_KEY', values.FALLBACK_LLM_API_KEY],
  ] as const;
  for (const [urlVar, value, keyVar, key] of endpoints) {
    if (!value) continue;
    const url = URL.canParse(value) ? new URL(value) : null;
    const allowedProtocol = url?.protocol === 'https:' ||
      (values.NODE_ENV !== 'production' && url?.protocol === 'http:');
    if (!url || !allowedProtocol || url.username || url.password || url.search || url.hash) {
      ctx.addIssue({ code: 'custom', path: [urlVar], message: '请填写合法的服务地址，生产环境要求 HTTPS，URL 不得携带凭证、查询参数或片段' });
    } else if (url.origin !== primary?.origin && !key) {
      ctx.addIssue({ code: 'custom', path: [keyVar], message: '独立供应商必须配置自己的 API Key' });
    }
  }
});

export interface LlmEndpointConfig {
  baseURL: string;
  apiKey: string;
  model: string;
}

export interface AppEnvConfig {
  port: number;
  nodeEnv: 'development' | 'production' | 'test';
  appAccessCode: string;
  sessionSecret: string;
  cookieSecure: 'auto' | 'true' | 'false';
  allowedOrigins: string[];
  vendorBrandName: string;
  vendorContact: string;
  licenseEdition: string;
  licenseExpiresAtRaw: string;
  licenseExpiresTimestamp: number | null;
  llmTimeoutMs: number;
  rateLimitAiPerHour: number;
  quoteLlm: LlmEndpointConfig;
  scriptLlm: LlmEndpointConfig;
  fallbackLlm: LlmEndpointConfig | null;
}

function parseAndValidateEnv(): AppEnvConfig {
  const parsed = rawEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error('\n==============================================================');
    console.error(' ❌ [启动环境自检失败] 服务端 .env 环境变量配置有误或缺失：');
    for (const issue of parsed.error.issues) {
      console.error(`   • ${issue.path.join('.') || 'ENV'}: ${issue.message}`);
    }
    console.error(' 👉 请检查项目根目录下的 .env 文件（可参考 .env.example 填写）。');
    console.error('==============================================================\n');
    process.exit(1);
  }

  const d = parsed.data;
  const allowedOrigins = d.ALLOWED_ORIGINS
    ? d.ALLOWED_ORIGINS.split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const quoteLlm: LlmEndpointConfig = {
    baseURL: d.LLM_BASE_URL,
    apiKey: d.LLM_API_KEY,
    model: d.LLM_QUOTE_MODEL,
  };

  const scriptLlm: LlmEndpointConfig = {
    baseURL: d.SCRIPT_LLM_BASE_URL || d.LLM_BASE_URL,
    apiKey: d.SCRIPT_LLM_API_KEY || d.LLM_API_KEY,
    model: d.LLM_SCRIPT_MODEL || d.LLM_QUOTE_MODEL,
  };

  let fallbackLlm: LlmEndpointConfig | null = null;
  if (d.FALLBACK_LLM_MODEL) {
    const fbKey = d.FALLBACK_LLM_API_KEY || d.LLM_API_KEY;
    if (fbKey) {
      fallbackLlm = {
        baseURL: d.FALLBACK_LLM_BASE_URL || d.LLM_BASE_URL,
        apiKey: fbKey,
        model: d.FALLBACK_LLM_MODEL,
      };
    }
  }

  return {
    port: d.PORT,
    nodeEnv: d.NODE_ENV,
    appAccessCode: d.APP_ACCESS_CODE,
    sessionSecret: d.SESSION_SECRET,
    cookieSecure: d.COOKIE_SECURE,
    allowedOrigins,
    vendorBrandName: d.VENDOR_BRAND_NAME,
    vendorContact: d.VENDOR_CONTACT,
    licenseEdition: d.LICENSE_EDITION,
    licenseExpiresAtRaw: d.LICENSE_EXPIRES_AT,
    licenseExpiresTimestamp: parseLicenseExpiry(d.LICENSE_EXPIRES_AT),
    llmTimeoutMs: d.LLM_TIMEOUT_MS,
    rateLimitAiPerHour: d.RATE_LIMIT_AI_PER_HOUR,
    quoteLlm,
    scriptLlm,
    fallbackLlm,
  };
}

export const envConfig: AppEnvConfig = parseAndValidateEnv();

export function isLicenseExpired(nowMs = Date.now()): boolean {
  if (envConfig.licenseExpiresTimestamp === null) return false;
  return nowMs >= envConfig.licenseExpiresTimestamp;
}
