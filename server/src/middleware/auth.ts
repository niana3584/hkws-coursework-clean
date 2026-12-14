import crypto from 'crypto';
import { CookieOptions, NextFunction, Request, Response } from 'express';
import { envConfig } from '../config/env';

export const SESSION_COOKIE_NAME = 'hq_session';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const accessCodeDigest = sha256Buffer(envConfig.appAccessCode);
const sessionSigningKey = crypto.createHmac('sha256', envConfig.sessionSecret)
  .update('horizon-quote session key v1:')
  .update(accessCodeDigest)
  .digest();

export interface SessionPayload {
  sub: 'authorized_member';
  iat: number;
  exp: number;
}

function sha256Buffer(input: string): Buffer {
  return crypto.createHash('sha256').update(input, 'utf8').digest();
}

function signHmacBase64Url(data: string): string {
  return crypto
    .createHmac('sha256', sessionSigningKey)
    .update(data, 'utf8')
    .digest('base64url');
}

/**
 * 恒定时间比较访问口令，彻底防御时序侧信道爆破
 */
export function verifyAccessCodeConstantTime(candidate: string): boolean {
  const hashCandidate = sha256Buffer(candidate);
  return crypto.timingSafeEqual(hashCandidate, accessCodeDigest);
}

export function createSignedSessionToken(): string {
  const now = Date.now();
  const payload: SessionPayload = {
    sub: 'authorized_member',
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = signHmacBase64Url(encodedPayload);
  return `${encodedPayload}.${signature}`;
}

export function verifySignedSessionToken(token: string | undefined): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encodedPayload, providedSig] = parts;
  if (!/^[\w-]{1,256}$/.test(encodedPayload) || !/^[\w-]{43}$/.test(providedSig)) return null;

  const providedBuf = Buffer.from(providedSig, 'ascii');
  const expectedBuf = Buffer.from(signHmacBase64Url(encodedPayload), 'ascii');
  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  try {
    const jsonStr = Buffer.from(encodedPayload, 'base64url').toString('utf8');
    const parsed = JSON.parse(jsonStr) as SessionPayload;
    const now = Date.now();
    if (
      parsed.sub !== 'authorized_member' ||
      !Number.isSafeInteger(parsed.iat) ||
      !Number.isSafeInteger(parsed.exp) ||
      parsed.iat > now ||
      parsed.exp !== parsed.iat + SESSION_TTL_MS ||
      now >= parsed.exp
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function sessionCookieOptions(req: Request): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: envConfig.cookieSecure === 'auto' ? req.secure : envConfig.cookieSecure === 'true',
    path: '/',
  };
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = verifySignedSessionToken(token);
  if (!session) {
    res.status(401).json({
      error: {
        code: 'UNAUTHORIZED',
        message: '未登录或会话已过期，请输入企业内部访问口令。',
      },
    });
    return;
  }
  res.locals.session = session;
  next();
}
