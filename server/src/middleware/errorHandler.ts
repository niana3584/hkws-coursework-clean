import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

export class AppServiceError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function globalErrorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof ZodError) {
    const firstMsg = err.issues[0]?.message || '请求参数格式不合法';
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: firstMsg,
      },
    });
    return;
  }

  if (err instanceof AppServiceError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
      },
    });
    return;
  }

  const parserError = err as { type?: string } | undefined;
  if (parserError?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'INVALID_JSON', message: '请求 JSON 格式无效' } });
    return;
  }
  if (parserError?.type === 'entity.too.large') {
    res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: '请求体不能超过 256 KB' } });
    return;
  }
  if (parserError?.type === 'charset.unsupported' || parserError?.type === 'encoding.unsupported') {
    res.status(415).json({ error: { code: 'UNSUPPORTED_BODY_ENCODING', message: '请求编码不受支持' } });
    return;
  }

  console.error('[Server Error] Unhandled request failure');

  res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: '服务暂时繁忙，请稍后重试。',
    },
  });
}
