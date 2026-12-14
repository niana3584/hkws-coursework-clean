import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { envConfig } from './config/env';
import { requireAuth } from './middleware/auth';
import { globalErrorHandler } from './middleware/errorHandler';
import { requireActiveLicense } from './middleware/licenseGuard';
import { loginRateLimiter } from './middleware/rateLimit';
import { catalogRepository } from './repositories/catalogRepository';
import { rulesRepository } from './repositories/rulesRepository';
import { tenantRepository } from './repositories/tenantRepository';
import { agentRouter } from './routes/agent';
import { authRouter, login, logout } from './routes/auth';
import { catalogRouter } from './routes/catalog';
import { getPublicConfig } from './routes/config';
import { getHealth } from './routes/health';
import { quoteRouter } from './routes/quotes';
import { multimodalRouter } from './routes/multimodal';

export function createApp() {
  tenantRepository.getTenantConfig();
  catalogRepository.getAll();
  catalogRepository.getScriptPresets();
  rulesRepository.getCompanyProfile();
  rulesRepository.getQuotingRules();
  rulesRepository.getScriptRules();

  const app = express();

  // Trust single hop reverse proxy (Nginx) for accurate X-Forwarded-For IP rate limiting
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );

  if (envConfig.allowedOrigins.length > 0) {
    app.use(
      cors({
        origin: (origin, callback) => {
          callback(null, Boolean(origin && envConfig.allowedOrigins.includes(origin)));
        },
        credentials: true,
      })
    );
  }

  app.use(cookieParser());
  const parseJson = express.json({ limit: '256kb' });

  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const origin = req.get('origin');
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method) && origin &&
      origin !== `${req.protocol}://${req.get('host')}` &&
      !envConfig.allowedOrigins.includes(origin)
    ) {
      res.status(403).json({ error: { code: 'ORIGIN_NOT_ALLOWED', message: '请求来源未经授权' } });
      return;
    }
    next();
  });

  app.get('/api/health', getHealth);
  app.get('/api/config/public', getPublicConfig);
  app.post('/api/auth/login', loginRateLimiter, requireActiveLicense, parseJson, login);
  app.post('/api/auth/logout', logout);

  app.use('/api', requireAuth, requireActiveLicense, parseJson);
  app.use('/api/auth', authRouter);
  app.use('/api/catalog', catalogRouter);
  app.use('/api/agent', agentRouter);
  app.use('/api/multimodal', multimodalRouter);
  app.use('/api/quotes', quoteRouter);

  // Unknown API 404 handler
  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: '请求的 API 接口不存在',
      },
    });
  });

  // Global desensitized error handler
  app.use(globalErrorHandler);

  return app;
}
