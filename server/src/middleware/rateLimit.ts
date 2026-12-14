import rateLimit from 'express-rate-limit';
import { envConfig } from '../config/env';

/**
 * 登录接口防爆破限流：单真实 IP 每 15 分钟最多允许 12 次口令尝试
 */
export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 12,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'TOO_MANY_LOGIN_ATTEMPTS',
      message: '访问口令尝试次数过多，请等待 15 分钟后再试。',
    },
  },
});

/**
 * AI 大模型接口防刷限流：按真实客户端 IP 每小时限制调用次数，保护 Token 余额
 */
export const aiRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: envConfig.rateLimitAiPerHour,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'AI_RATE_LIMIT_EXCEEDED',
      message: `当前网络本小时 AI 调用已达上限（${envConfig.rateLimitAiPerHour} 次/小时），请稍后再试或使用右侧手动选品。`,
    },
  },
});
