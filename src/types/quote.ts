export type ProductCategory = 'barrier' | 'cctv' | 'access' | 'service';

export interface ProductItem {
  id: string;
  category: ProductCategory;
  model: string;
  name: string;
  specs: string;
  unit: string;
  wholesalePrice: number;
  keywords: string[];
  image?: string;
  tags?: string[];
}

export interface QuoteLineItem {
  id: string;
  productId: string;
  category: ProductCategory;
  model: string;
  name: string;
  specs: string;
  unit: string;
  wholesalePrice: number;
  quantity: number;
  customerUnitPrice: number;
  rowMarkupPercent: number;
  isPriceLocked: boolean;
  isCustom?: boolean;
  remark?: string;
}

export interface QuoteDocument {
  id: string;
  quoteNo: string;
  projectName: string;
  customerName: string;
  businessType: 'security';
  creator: string;
  createdAt: string;
  updatedAt: string;
  status: 'draft' | 'final';
  version: number;
  favorite: boolean;
  comparisonBaseId?: string;
  items: QuoteLineItem[];
  globalMarkupPercent: number;
  taxMode: TaxMode;
  taxBasis: 'add-on';
  discountAmount: number;
  wipeDiscount: number;
  marginFloor: number;
  targetBudget: number | null;
}

export type TaxMode = 'none' | 'normal_3' | 'vat_13';

export type LeftWorkspaceTab = 'agent' | 'scripts';
export type MobileTab = 'agent' | 'quote' | 'scripts';

export interface MissingRecommendationItem {
  productId: string;
  model: string;
  name: string;
  quantity: number;
  unit: string;
}

export interface MissingRecommendation {
  id: string;
  title: string;
  reason: string;
  items: MissingRecommendationItem[];
}

export interface AgentDeviceLine {
  productId: string;
  model: string;
  name: string;
  category: ProductCategory;
  unit: string;
  quantity: number;
  action: 'add' | 'set' | 'remove';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  actionSummary?: string[];
  devices?: AgentDeviceLine[];
  recommendations?: MissingRecommendation[];
  modelBadge?: string;
  isStreaming?: boolean;
}

export interface SalesScriptPreset {
  id: string;
  label: string;
  customerPrompt: string;
  wechatReply: string;
  alternativeReply: string;
  subtextAnalysis: string;
  nextStepGuide: string;
  avoidTip: string;
}

export interface SalesScriptResult {
  scenarioTitle: string;
  wechatReply: string;
  alternativeReply: string;
  subtextAnalysis: string;
  nextStepGuide: string;
  avoidTip: string;
  modelUsed?: string;
  isFallback?: boolean;
}

export interface TenantPublicConfig {
  companyName: string;
  shortBrandName: string;
  englishBadge: string;
  headerSubtitle: string;
  canvasSubtitle: string;
  catalogDrawerTitle: string;
  excelCustomerTitle: string;
  excelCustomerSubtitle: string;
  excelInternalTitle: string;
  excelFilePrefix: string;
  quoteNoPrefix: string;
  defaultProjectName: string;
  defaultSalesName: string;
  defaultSalesPhone: string;
  defaultValidDays: number;
  standardTerms: string;
  servicePromiseLine: string;
  marginRedlinePercent: number;
  redlineApproverTitle: string;
  scriptAdvantageHint: string;
  welcomeMessage: string;
  quickCapsules: string[];
}

export interface LicensePublicInfo {
  edition: string;
  isExpired: boolean;
  expiresAt: string | null;
  vendorContact: string | null;
}

export interface PublicAppConfigResponse {
  vendorName: string;
  version: string;
  license: LicensePublicInfo;
  tenant: Pick<TenantPublicConfig, 'companyName' | 'shortBrandName' | 'englishBadge' | 'headerSubtitle'>;
}

export interface ExportCustomerOptions {
  projectName: string;
  customerName?: string;
  customerContact?: string;
  customerPhone?: string;
  schemeFeatures?: string;
  quoteNo: string;
  salesName: string;
  salesPhone: string;
  validDays: number;
  includeStandardTerms: boolean;
  termsText: string;
}

export const CATEGORY_META: Record<
  ProductCategory,
  { label: string; shortLabel: string; badgeClass: string }
> = {
  barrier: {
    label: '车辆道闸',
    shortLabel: '道闸',
    badgeClass: 'bg-graphite-900/[0.06] text-graphite-700 border-graphite-900/[0.12]',
  },
  cctv: {
    label: '视频监控',
    shortLabel: '监控',
    badgeClass: 'bg-steel/[0.08] text-steel border-steel/20',
  },
  access: {
    label: '门禁与人员通道',
    shortLabel: '通道',
    badgeClass: 'bg-ok/[0.08] text-ok border-ok/20',
  },
  service: {
    label: '辅材与维保',
    shortLabel: '辅材/施工',
    badgeClass: 'bg-warn/[0.09] text-warn border-warn/[0.22]',
  },
};

export const TAX_CONFIG: Record<
  TaxMode,
  { label: string; shortLabel: string; rate: number; ratePercent: 0 | 3 | 13 }
> = {
  none: { label: '不含税 (0%)', shortLabel: '不含税 0%', rate: 0, ratePercent: 0 },
  normal_3: { label: '普票 (+3%)', shortLabel: '增值税普票 3%', rate: 0.03, ratePercent: 3 },
  vat_13: { label: '专票 (+13%)', shortLabel: '增值税专票 13%', rate: 0.13, ratePercent: 13 },
};

export const PRICING_PRESETS = [
  { label: '同行批发', code: 'TIER-A', percent: 105 },
  { label: '渠道老客', code: 'TIER-B', percent: 112 },
  { label: '工程项目', code: 'TIER-C', percent: 115 },
  { label: '终端零售', code: 'TIER-D', percent: 120 },
] as const;
