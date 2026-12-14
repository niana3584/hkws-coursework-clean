import { NextFunction, Request, Response } from 'express';
import { envConfig, isLicenseExpired } from '../config/env';

export function requireActiveLicense(_req: Request, res: Response, next: NextFunction): void {
  if (isLicenseExpired()) {
    res.status(403).json({
      error: {
        code: 'LICENSE_EXPIRED',
        message: '当前系统的商业体验授权已到期，请联系技术提供方续期或升级正式商业授权。',
        vendorName: envConfig.vendorBrandName,
        vendorContact: envConfig.vendorContact || null,
        licenseEdition: envConfig.licenseEdition,
        expiresAt: envConfig.licenseExpiresAtRaw || null,
      },
    });
    return;
  }
  next();
}
