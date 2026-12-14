export type ProductCategory = 'barrier' | 'cctv' | 'access' | 'service';

export interface CatalogItem {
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

export interface DesensitizedCatalogPromptItem {
  id: string;
  category: ProductCategory;
  model: string;
  name: string;
  specs: string;
  unit: string;
}

export interface ScriptPresetItem {
  id: string;
  label: string;
  customerPrompt: string;
  wechatReply: string;
  alternativeReply: string;
  subtextAnalysis: string;
  nextStepGuide: string;
  avoidTip: string;
}

export interface TenantConfig {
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
  initialPreloadItems: Array<{ productId: string; quantity: number }>;
}

export type PublicTenantView = Pick<TenantConfig, 'companyName' | 'shortBrandName' | 'englishBadge' | 'headerSubtitle'>;

export interface ICatalogRepository {
  getAll(): CatalogItem[];
  getById(id: string): CatalogItem | undefined;
  getPromptSummary(): DesensitizedCatalogPromptItem[];
  getScriptPresets(): ScriptPresetItem[];
}

export interface ITenantRepository {
  getTenantConfig(): TenantConfig;
  getPublicTenantView(): PublicTenantView;
}

export interface IRulesRepository {
  getCompanyProfile(): string;
  getQuotingRules(): string;
  getScriptRules(): string;
}
