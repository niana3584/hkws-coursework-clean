import { Request, RequestHandler, Response, Router } from 'express';
import { z } from 'zod';
import {
  createSignedSessionToken,
  sessionCookieOptions,
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  SessionPayload,
  verifyAccessCodeConstantTime,
} from '../middleware/auth';

export const authRouter = Router();

const loginBodySchema = z.object({
  accessCode: z
    .string({ error: '请输入内部访问口令' })
    .min(1, '内部访问口令不能为空')
    .max(128, '口令长度超出限制'),
});

export const login: RequestHandler = (req, res, next) => {
  try {
    const { accessCode } = loginBodySchema.parse(req.body);
    if (!verifyAccessCodeConstantTime(accessCode)) {
      res.status(401).json({
        error: {
          code: 'INVALID_ACCESS_CODE',
          message: '内部访问口令错误，请核对后重新输入。',
        },
      });
      return;
    }

    const token = createSignedSessionToken();
    res.cookie(SESSION_COOKIE_NAME, token, { ...sessionCookieOptions(req), maxAge: SESSION_TTL_MS });

    res.json({
      authenticated: true,
    });
  } catch (err) {
    next(err);
  }
};

export const logout: RequestHandler = (req, res) => {
  res.clearCookie(SESSION_COOKIE_NAME, sessionCookieOptions(req));
  res.json({ authenticated: false });
};

authRouter.get('/me', (_req: Request, res: Response<unknown, { session: SessionPayload }>) => {
  res.json({
    authenticated: true,
    expiresAt: res.locals.session.exp,
  });
});
