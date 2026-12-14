import { create } from 'zustand';
import { ApiClientError, apiRequest, invalidateApiSession } from '../services/apiClient';
import { clearCachedCatalog } from '../services/catalogService';
import {
  LicensePublicInfo,
  PublicAppConfigResponse,
  TenantPublicConfig,
} from '../types/quote';
import { useQuoteStore } from './useQuoteStore';

const FALLBACK_TENANT: TenantPublicConfig = {
  companyName: "智眸课程演示版",
  shortBrandName: "智眸 · 课程演示",
  englishBadge: "HORIZON DEMO",
  headerSubtitle: "课程演示 · 智能配单工作台",
  canvasSubtitle: "演示工程报价画布",
  catalogDrawerTitle: "课程示例产品与服务",
  excelCustomerTitle: "课程示例报价单",
  excelCustomerSubtitle: "虚构情景与价格，仅供课程展示",
  excelInternalTitle: "演示成本与毛利核算表（虚构数据）",
  excelFilePrefix: "智眸课程演示",
  quoteNoPrefix: "DEMO-QT",
  defaultProjectName: "示例园区安防方案",
  defaultSalesName: "演示顾问",
  defaultSalesPhone: "",
  defaultValidDays: 7,
  standardTerms: "人物、项目、价格和规则均为虚构课程样例，不作为真实采购或商业报价依据。",
  servicePromiseLine: "课程交互原型：选型、核算与方案导出",
  marginRedlinePercent: 20,
  redlineApproverTitle: "演示负责人",
  scriptAdvantageHint: "说明方案差异，并明确所有金额为演示数据",
  welcomeMessage: "智眸课程演示版已就绪。请使用虚构项目体验配单与报价；所有底价均为演示数据。",
  quickCapsules: [],
};

function clearWorkspace(tenant: TenantPublicConfig): TenantPublicConfig {
  invalidateApiSession();
  clearCachedCatalog();
  useQuoteStore.getState().clearWorkspaceOnLogout();
  const { companyName, shortBrandName, englishBadge, headerSubtitle } = tenant;
  return { ...FALLBACK_TENANT, companyName, shortBrandName, englishBadge, headerSubtitle };
}

export type AuthStage = 'booting' | 'locked' | 'authenticated';

interface AppConfigState {
  vendorName: string;
  version: string;
  license: LicensePublicInfo;
  tenant: TenantPublicConfig;
  authStage: AuthStage;
  isCatalogLoaded: boolean;

  bootstrapApp: () => Promise<boolean>;
  loginWithCode: (accessCode: string) => Promise<void>;
  logoutSession: () => Promise<void>;
  markUnauthorized: () => void;
  markLicenseExpired: (patch: {
    vendorName?: string;
    vendorContact?: string | null;
    expiresAt?: string | null;
    licenseEdition?: string;
  }) => void;
  setAuthenticatedTenant: (tenant: TenantPublicConfig) => void;
}

export const useAppConfigStore = create<AppConfigState>((set, get) => ({
  vendorName: '课程演示',
  version: 'v1.0',
  license: {
    edition: '课程作业',
    isExpired: false,
    expiresAt: null,
    vendorContact: null,
  },
  tenant: FALLBACK_TENANT,
  authStage: 'booting',
  isCatalogLoaded: false,

  bootstrapApp: async () => {
    try {
      const pub = await apiRequest<PublicAppConfigResponse>('/api/config/public', {
        method: 'GET',
        skipAuthRedirect: true,
      });

      document.title = `${pub.tenant.shortBrandName} (${pub.tenant.englishBadge}) — ${pub.tenant.companyName}`;

      set({
        vendorName: pub.vendorName || '课程演示',
        version: pub.version || 'v1.0',
        license: pub.license,
        tenant: { ...FALLBACK_TENANT, ...pub.tenant },
      });

      if (pub.license.isExpired) {
        set({ authStage: 'locked' });
        return false;
      }

      // Check current HttpOnly cookie session
      try {
        await apiRequest<{ authenticated: boolean }>('/api/auth/me', {
          method: 'GET',
          skipAuthRedirect: true,
        });
        set({ authStage: 'authenticated' });
        return true;
      } catch {
        set({ authStage: 'locked' });
        return false;
      }
    } catch {
      set({ authStage: 'locked' });
      return false;
    }
  },

  loginWithCode: async (accessCode: string) => {
    await apiRequest<{ authenticated: boolean }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ accessCode }),
      skipAuthRedirect: true,
    });
    try {
      await apiRequest<{ authenticated: true; expiresAt: number }>('/api/auth/me', { skipAuthRedirect: true });
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 401) {
        throw new ApiClientError(401, 'SESSION_COOKIE_MISSING', '浏览器未建立会话，请确认允许 Cookie，并使用正确的 HTTP 或 HTTPS 地址。');
      }
      throw error;
    }
    set({ authStage: 'authenticated' });
  },

  logoutSession: async () => {
    if (get().authStage !== 'authenticated') return;
    set({ authStage: 'booting', tenant: clearWorkspace(get().tenant), isCatalogLoaded: false });
    try {
      await apiRequest('/api/auth/logout', {
        method: 'POST',
        skipAuthRedirect: true,
      });
    } finally {
      set({ authStage: 'locked' });
    }
  },

  markUnauthorized: () => {
    set({ authStage: 'locked', tenant: clearWorkspace(get().tenant), isCatalogLoaded: false });
  },

  markLicenseExpired: (patch) => {
    const tenant = clearWorkspace(get().tenant);
    set((state) => ({
      authStage: 'locked',
      isCatalogLoaded: false,
      tenant,
      vendorName: patch.vendorName || state.vendorName,
      license: {
        ...state.license,
        edition: patch.licenseEdition || state.license.edition,
        isExpired: true,
        vendorContact:
          patch.vendorContact !== undefined
            ? patch.vendorContact
            : state.license.vendorContact,
        expiresAt:
          patch.expiresAt !== undefined ? patch.expiresAt : state.license.expiresAt,
      },
    }));
  },

  setAuthenticatedTenant: (tenant) => set({ tenant, isCatalogLoaded: true }),
}));
