import { RequestHandler } from 'express';
import { envConfig, isLicenseExpired } from '../config/env';
import { tenantRepository } from '../repositories/tenantRepository';

/**
 * GET /api/config/public
 * 免登录公开配置：仅返回非敏感白标展示信息、授权状态、出品方署名（严禁泄露批发底价与任何密钥）
 */
export const getPublicConfig: RequestHandler = (_req, res) => {
  const tenant = tenantRepository.getPublicTenantView();
  const expired = isLicenseExpired();

  res.json({
    vendorName: envConfig.vendorBrandName,
    version: 'v1.0',
    license: {
      edition: envConfig.licenseEdition,
      isExpired: expired,
      expiresAt: envConfig.licenseExpiresAtRaw || null,
      // 仅当授权到期时才向前端下发商务续期联系方式
      vendorContact: expired ? envConfig.vendorContact || null : null,
    },
    tenant,
  });
};
