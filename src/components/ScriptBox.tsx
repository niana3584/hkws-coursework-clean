import { useEffect, useId, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  Check,
  Copy,
  Crosshair,
  Lightbulb,
  MessageCircle,
  Sparkles,
} from 'lucide-react';
import { ApiClientError } from '../services/apiClient';
import { generateSalesScript, getScriptPresets } from '../services/scriptService';
import { useQuoteStore } from '../store/useQuoteStore';
import { priceQuote } from '../domain/quotePlanning';
import { AttachmentChips, AttachmentClock, AttachmentControls, VoiceRecorderStatus } from './AgentAttachments';
import { useMultimodalAgent } from '../hooks/useMultimodalAgent';
import { useVoiceRecorder } from '../hooks/useVoiceRecorder';
import { useAppConfigStore } from '../store/useAppConfigStore';
import { useToastStore } from '../store/useToastStore';
import { SalesScriptResult } from '../types/quote';
import { ApertureMark } from './ui/ApertureMark';
import { Segmented } from './ui/Segmented';

const EASE = [0.16, 1, 0.3, 1] as const;

const THINKING_STEPS = [
  '正在生成话术…',
  '正在整理微信回复与下一步建议…',
  '仍在等待模型响应…',
];

export function ScriptBox() {
  const composerId = useId();
  const presets = getScriptPresets();
  const { tenant } = useAppConfigStore();
  const pushToast = useToastStore((s) => s.pushToast);
  const attachments = useMultimodalAgent('script', (message) => pushToast(message, 'warning'));

  const firstPreset = presets[0];
  const [activePresetId, setActivePresetId] = useState<string>(firstPreset?.id || '');
  const [customInput, setCustomInput] = useState<string>(firstPreset?.customerPrompt || '');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const voice = useVoiceRecorder((text) => {
    setCustomInput((draft) => draft + (draft && !/\s$/.test(draft) ? '\n' : '') + text);
    attachments.resetClock();
    requestAnimationFrame(() => inputRef.current?.focus());
  }, (message) => pushToast(message, 'warning'), '点击「传录音」上传录音文件');
  const [replyVariant, setReplyVariant] = useState<'primary' | 'alt'>('primary');
  const [isGenerating, setIsGenerating] = useState(false);
  const [thinkingText, setThinkingText] = useState(THINKING_STEPS[0]);
  const [copied, setCopied] = useState(false);
  const [includeQuote, setIncludeQuote] = useState(false);

  const [result, setResult] = useState<SalesScriptResult | null>(() =>
    firstPreset
      ? {
          scenarioTitle: firstPreset.label,
          wechatReply: firstPreset.wechatReply,
          alternativeReply: firstPreset.alternativeReply,
          subtextAnalysis: firstPreset.subtextAnalysis,
          nextStepGuide: firstPreset.nextStepGuide,
          avoidTip: firstPreset.avoidTip,
        }
      : null
  );

  useEffect(() => {
    if (!result && presets.length > 0) {
      const p = presets[0];
      setActivePresetId(p.id);
      setCustomInput(p.customerPrompt);
      setResult({
        scenarioTitle: p.label,
        wechatReply: p.wechatReply,
        alternativeReply: p.alternativeReply,
        subtextAnalysis: p.subtextAnalysis,
        nextStepGuide: p.nextStepGuide,
        avoidTip: p.avoidTip,
      });
    }
  }, [presets, result]);

  const runLlmScript = async (customerMessage: string, scenarioTag?: string) => {
    if ((!customerMessage.trim() && !attachments.files.length) || isGenerating || attachments.preparing || voice.busy) return;
    setCopied(false);
    setReplyVariant('primary');
    setIsGenerating(true);
    setThinkingText(THINKING_STEPS[0]);

    let idx = 0;
    const timer = setInterval(() => {
      idx = Math.min(THINKING_STEPS.length - 1, idx + 1);
      setThinkingText(THINKING_STEPS[idx]);
    }, 1800);

    try {
      const quote = useQuoteStore.getState();
      const models = quote.items.slice(0, 12).map(({ model, quantity, unit }) => `${model || '自定义商品'} ×${quantity}${unit}`).join('、');
      const context = includeQuote && quote.items.length > 0
        ? `\n报价背景（仅客户可见信息）：${models.slice(0, 400)}。当前总价 ¥${priceQuote(quote).finalTotal.toFixed(2)}。`
        : '';
      const instruction = customerMessage.trim() || '请识别附件里的客户原话和语境，并生成回复。';
      const res = await attachments.run((files, signal, uploadProgress) => generateSalesScript({
        customerMessage: instruction.slice(0, 2000 - context.length) + context,
        scenarioTag,
        files,
        signal,
        uploadProgress,
      }));
      setResult(res);
    } catch (err) {
      const msg = err instanceof ApiClientError || (err instanceof DOMException && err.name === 'TimeoutError') ? err.message : '话术生成失败，请稍后重试';
      pushToast(msg, 'warning');
    } finally {
      clearInterval(timer);
      setIsGenerating(false);
    }
  };

  const handleSelectPreset = async (presetId: string) => {
    const found = presets.find((p) => p.id === presetId);
    if (!found || isGenerating) return;
    setActivePresetId(found.id);
    setCustomInput(found.customerPrompt);
    setResult({
      scenarioTitle: found.label,
      wechatReply: found.wechatReply,
      alternativeReply: found.alternativeReply,
      subtextAnalysis: found.subtextAnalysis,
      nextStepGuide: found.nextStepGuide,
      avoidTip: found.avoidTip,
    });
    await runLlmScript(found.customerPrompt, found.label);
  };

  const handleCustomGenerate = async () => {
    const trimmed = customInput.trim();
    if ((!trimmed && !attachments.files.length) || isGenerating || attachments.preparing || voice.busy) return;
    const matchedPreset = presets.find((p) => p.id === activePresetId);
    const tag =
      matchedPreset && matchedPreset.customerPrompt === trimmed ? matchedPreset.label : undefined;
    if (!tag) setActivePresetId('');
    await runLlmScript(trimmed, tag);
  };

  const displayedWechatText =
    replyVariant === 'alt' && result?.alternativeReply
      ? result.alternativeReply
      : result?.wechatReply || '';

  const handleCopyWechat = async () => {
    if (!displayedWechatText) return;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(displayedWechatText);
      } else {
        const ta = document.createElement('textarea');
        ta.value = displayedWechatText;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      pushToast('微信极简话术已复制，可直接粘贴发送客户', 'success');
      setTimeout(() => setCopied(false), 2400);
    } catch {
      pushToast('复制失败，请手动长按选择文本复制', 'warning');
    }
  };

  return (
    <div className="wb-sales cockpit-scroll flex h-full flex-col space-y-4 overflow-y-auto px-5 pb-4 pt-2 text-fog-50">
      {/* Combat Scenario Pills */}
      {presets.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <span className="eyebrow text-fog-300">常用场景</span>
          </div>
          <div className="script-presets flex flex-wrap gap-1.5">
            {presets.map((p) => {
              const isActive = activePresetId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={isGenerating}
                  onClick={() => handleSelectPreset(p.id)}
                  aria-pressed={isActive}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-all duration-200 active:scale-[0.97] disabled:opacity-45 ${
                    isActive
                      ? 'bg-fog-50 text-ink-900 shadow-[0_2px_10px_rgba(255,255,255,0.14)]'
                      : 'bg-white/[0.04] text-fog-400 ring-1 ring-inset ring-white/[0.07] hover:bg-white/[0.08] hover:text-fog-50'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isActive ? 'bg-signal' : 'bg-fog-600'
                    }`}
                  />
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Customer Raw Objection Composer */}
      <div onPaste={attachments.paste} className="wb-sales-input rounded-[18px] bg-ink-800 p-3.5 shadow-ink-raised">
        <div className="mb-2 flex items-center justify-between">
          <label htmlFor={composerId} className="text-[13px] font-medium text-fog-200">
            客户原话或现场情况
          </label>
        </div>
        <VoiceRecorderStatus voice={voice} />
        <AttachmentChips controls={attachments} />
        <textarea
          ref={inputRef}
          id={composerId}
          rows={3}
          value={customInput}
          disabled={isGenerating}
          onChange={(e) => { setCustomInput(e.target.value); attachments.resetClock(); }}
          placeholder="粘贴客户刚发来的压价、索要账期或竞品对比原话…"
          className="field-ink resize-none p-3 text-sm leading-relaxed disabled:opacity-50"
        />
        <div className="script-commands mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <label title={tenant.scriptAdvantageHint} className="order-2 flex basis-full items-center gap-1.5 text-xs text-fog-300 lg:order-none lg:basis-auto">
            <input type="checkbox" checked={includeQuote} onChange={(event) => setIncludeQuote(event.target.checked)} disabled={isGenerating} />
            带入当前报价的公开信息
          </label>
          <AttachmentControls controls={attachments} voice={voice} />
          <div className="ml-auto"><AttachmentClock controls={attachments} /></div>
          <button
            type="button"
            disabled={(!customInput.trim() && !attachments.files.length) || isGenerating || attachments.preparing || voice.busy}
            onClick={handleCustomGenerate}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-signal px-3.5 text-xs font-semibold text-white shadow-[0_4px_14px_-4px_rgba(229,50,45,0.68)] transition-all duration-200 hover:bg-signal-soft active:scale-[0.97] disabled:bg-white/[0.06] disabled:text-fog-600 disabled:shadow-none lg:h-8"
          >
            {isGenerating ? (
              <ApertureMark size={14} spin className="text-fog-300" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span>{isGenerating ? '生成中…' : '生成话术'}</span>
          </button>
        </div>
      </div>

      {/* Mobile keeps the original document flow. Desktop scrolls results above the input. */}
      <div className="wb-sales-results shrink-0">
      {isGenerating ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-[18px] bg-ink-800 px-5 py-9 text-center shadow-ink-raised">
          <ApertureMark size={28} spin live className="text-fog-200" />
          <span className="bg-gradient-to-r from-fog-500 via-fog-50 to-fog-500 bg-[length:200%_100%] bg-clip-text text-xs text-transparent animate-shimmer">
            {thinkingText}
          </span>
        </div>
      ) : result ? (
        <motion.div
          key={result.scenarioTitle + result.wechatReply.slice(0, 14)}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, ease: EASE }}
          className="space-y-3"
        >
          {/* Card A · WeChat Direct Send */}
          <div className="overflow-hidden rounded-[18px] bg-ink-800 shadow-ink-raised">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <span className="grid h-6 w-6 place-items-center rounded-lg bg-ok/15 text-ok-soft ring-1 ring-inset ring-ok-soft/25">
                  <MessageCircle className="h-3.5 w-3.5" />
                </span>
                <span className="text-sm font-semibold text-fog-50">微信回复</span>

                {result.alternativeReply && (
                  <Segmented<'primary' | 'alt'>
                    id="script-variant"
                    tone="ink"
                    size="sm"
                    value={replyVariant}
                    onChange={(v) => {
                      setReplyVariant(v);
                      setCopied(false);
                    }}
                    ariaLabel="切换话术切入角度"
                    options={[
                      { value: 'primary', label: '主推版' },
                      { value: 'alt', label: '备选角度' },
                    ]}
                  />
                )}
              </div>

              <button
                type="button"
                onClick={handleCopyWechat}
                className={`inline-flex h-7 items-center gap-1 rounded-full px-3 text-[11px] font-medium transition-all duration-150 active:scale-95 ${
                  copied
                    ? 'bg-ok/20 text-ok-soft ring-1 ring-inset ring-ok-soft/40'
                    : 'bg-white/[0.06] text-fog-50 ring-1 ring-inset ring-white/[0.09] hover:bg-white/[0.11]'
                }`}
              >
                {copied ? (
                  <>
                    <Check className="h-3 w-3" />
                    <span>已复制 ✓</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>一键复制</span>
                  </>
                )}
              </button>
            </div>

            <div className="p-4">
              <div className="border-l-2 border-ok-soft/55 pl-3.5">
                <p className="select-text text-sm leading-relaxed text-fog-50">
                  {displayedWechatText}
                </p>
              </div>
            </div>
          </div>

          {/* Card B · Tactical Breakdown */}
          <div className="overflow-hidden rounded-[18px] bg-ink-800 shadow-ink-raised">
            <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <span className="grid h-6 w-6 place-items-center rounded-lg bg-signal/15 text-signal-soft ring-1 ring-inset ring-signal/25">
                  <Crosshair className="h-3.5 w-3.5" />
                </span>
                <span className="text-sm font-semibold text-fog-50">销售内参</span>
              </div>
              {result.modelUsed && (
                <span className="shrink-0 text-xs text-fog-400" title={result.scenarioTitle}>
                  {result.isFallback ? '备用模型 · ' : ''}<span className="font-mono">{result.modelUsed}</span>
                </span>
              )}
            </div>

            <div className="divide-y divide-white/[0.05] px-4">
              {/* 01 Subtext */}
              <div className="py-3.5">
                <div className="flex items-center gap-2 text-[11px] font-medium text-warn-soft">
                  <span className="font-mono text-[10px] text-fog-600">01</span>
                  <Lightbulb className="h-3.5 w-3.5 shrink-0" />
                  <span>客户潜台词</span>
                </div>
                <p className="mt-1.5 pl-6 text-[13px] leading-relaxed text-fog-200">
                  {result.subtextAnalysis}
                </p>
              </div>

              {/* 02 Next Step */}
              <div className="py-3.5">
                <div className="flex items-center gap-2 text-[11px] font-medium text-steel-soft">
                  <span className="font-mono text-[10px] text-fog-600">02</span>
                  <Crosshair className="h-3.5 w-3.5 shrink-0" />
                  <span>下一步反问 / 动作</span>
                </div>
                <p className="mt-1.5 pl-6 text-[13px] leading-relaxed text-fog-200">
                  {result.nextStepGuide}
                </p>
              </div>

              {/* 03 Pitfall */}
              {result.avoidTip && (
                <div className="py-3.5">
                  <div className="flex items-center gap-2 text-[11px] font-medium text-signal-soft">
                    <span className="font-mono text-[10px] text-fog-600">03</span>
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>谈判避坑禁区</span>
                  </div>
                  <p className="mt-1.5 pl-6 text-[13px] leading-relaxed text-fog-200">
                    {result.avoidTip}
                  </p>
                </div>
              )}
            </div>
          </div>
        </motion.div>
      ) : null}
      </div>
    </div>
  );
}
