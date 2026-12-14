import { AI_REQUEST_TIMEOUT_MS, agentRequestBody, apiRequest, type AgentUploadProgress } from './apiClient';
import { getCachedScriptPresets } from './catalogService';
import { SalesScriptPreset, SalesScriptResult } from '../types/quote';

interface ScriptAgentApiResponse {
  wechatReply: string;
  alternativeReply: string;
  subtextAnalysis: string;
  nextStepGuide: string;
  avoidTip: string;
  meta: {
    modelUsed: string;
    isFallback: boolean;
    latencyMs: number;
  };
}

export function getScriptPresets(): SalesScriptPreset[] {
  return getCachedScriptPresets();
}

export async function generateSalesScript(params: {
  customerMessage: string;
  scenarioTag?: string;
  tone?: string;
  files?: readonly File[];
  signal?: AbortSignal;
  uploadProgress?: AgentUploadProgress;
}): Promise<SalesScriptResult> {
  const res = await apiRequest<ScriptAgentApiResponse>('/api/agent/script', {
    method: 'POST',
    timeoutMs: AI_REQUEST_TIMEOUT_MS,
    signal: params.signal,
    uploadProgress: params.uploadProgress,
    body: agentRequestBody({
      customerMessage: params.customerMessage.trim() || '请根据附件识别客户原话和语境，并生成回复。',
      ...(params.scenarioTag ? { scenarioTag: params.scenarioTag } : {}),
      ...(params.tone ? { tone: params.tone } : {}),
    }, params.files),
  });

  return {
    scenarioTitle: params.scenarioTag || '智能客情破局方案',
    wechatReply: res.wechatReply,
    alternativeReply: res.alternativeReply,
    subtextAnalysis: res.subtextAnalysis,
    nextStepGuide: res.nextStepGuide,
    avoidTip: res.avoidTip,
    modelUsed: res.meta?.modelUsed,
    isFallback: res.meta?.isFallback,
  };
}
