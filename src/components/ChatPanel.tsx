import { QuoteSuggestion } from './QuoteSuggestion';
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowUp,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  CornerDownLeft,
  PlusCircle,
  Radar,
  Sparkles,
} from 'lucide-react';
import { processUserAgentCommand } from '../services/agentService';
import { ApiClientError } from '../services/apiClient';
import { useAppConfigStore } from '../store/useAppConfigStore';
import { useQuoteStore } from '../store/useQuoteStore';
import { useToastStore } from '../store/useToastStore';
import { MissingRecommendation } from '../types/quote';
import { ApertureMark } from './ui/ApertureMark';
import { HikvisionLogo } from './ui/HikvisionLogo';
import { AttachmentChips, AttachmentClock, AttachmentControls, VoiceRecorderButton, VoiceRecorderStatus } from './AgentAttachments';
import { useMultimodalAgent } from '../hooks/useMultimodalAgent';
import { AgentDeviceStrip } from './AgentDeviceStrip';

import { useVoiceRecorder } from '../hooks/useVoiceRecorder';

const EASE = [0.16, 1, 0.3, 1] as const;

export function ChatPanel({ quickRequest }: { quickRequest: number }) {
  const {
    messages,
    isAgentThinking,
    thinkingLabel,
    items,
    applyMissingRecommendations,
    setMobileTab,
  } = useQuoteStore();
  const { tenant } = useAppConfigStore();
  const pushToast = useToastStore((s) => s.pushToast);
  const attachments = useMultimodalAgent('quote', (message) => pushToast(message, 'warning'));
  const reduceMotion = useReducedMotion();

  const [input, setInput] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const desktopInput = useRef<HTMLTextAreaElement>(null);
  const voice = useVoiceRecorder((text) => {
    setInput((draft) => draft + (draft && !/\s$/.test(draft) ? ' ' : '') + text);
    attachments.resetClock();
    requestAnimationFrame(() => (desktopInput.current ?? inputRef.current)?.focus());
  }, (message) => pushToast(message, 'warning'));
  const [showQuick, setShowQuick] = useState(false);
  useEffect(() => {
    if (quickRequest) setShowQuick(true);
  }, [quickRequest]);
  const [mobileLayout, setMobileLayout] = useState(() => !window.matchMedia('(min-width: 1024px)').matches);
  const [mobileQuickOverride, setMobileQuickOverride] = useState<boolean>();
  const hasUserMessages = messages.some((message) => message.role === 'user');
  const [shortScreen, setShortScreen] = useState(() => window.matchMedia('(max-height: 680px)').matches);
  const quickExpanded = mobileLayout ? (mobileQuickOverride ?? (!hasUserMessages && !shortScreen)) : showQuick;

  useEffect(() => {
    const query = window.matchMedia('(min-width: 1024px)');
    const onChange = () => setMobileLayout(!query.matches);
    const height = window.matchMedia('(max-height: 680px)');
    const onHeight = () => setShortScreen(height.matches);
    query.addEventListener('change', onChange);
    height.addEventListener('change', onHeight);
    return () => {
      query.removeEventListener('change', onChange);
      height.removeEventListener('change', onHeight);
    };
  }, []);
  useEffect(() => setMobileQuickOverride(undefined), [hasUserMessages]);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'end' });
  }, [messages, isAgentThinking, reduceMotion]);

  const handleSend = async (customText?: string) => {
    const isManualInput = customText === undefined;
    const target = (customText ?? input).trim();
    if ((!target && !attachments.files.length) || isAgentThinking || attachments.preparing || voice.busy) return;

    setShowQuick(false);
    try {
      await attachments.run((files, signal, uploadProgress) => processUserAgentCommand(target, files, signal, uploadProgress));
      // Only clear the typed prompt after success, so failures never lose work.
      if (isManualInput) setInput('');
    } catch (err) {
      pushToast(err instanceof ApiClientError || (err instanceof DOMException && err.name === 'TimeoutError') ? err.message : '智能配单服务调用异常，请稍后重试', 'warning');
    }
  };

  const isRecommendationFulfilled = (rec: MissingRecommendation): boolean =>
    rec.items.every((req) => items.some((line) => line.productId === req.productId && line.quantity >= 1));

  const handleFulfillRecommendation = (rec: MissingRecommendation) => {
    applyMissingRecommendations(rec.items);
    pushToast(`已补齐 ${rec.items.length} 项推荐配件至报价单`, 'success');
  };

  const quickCapsules = tenant.quickCapsules || [];

  return (
    <div className="relative flex h-full flex-col text-fog-50">
      {/* Conversation viewport with centered Hikvision optical emblem watermark */}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {/* Centered background brand emblem — anchors the dark cockpit so empty space feels precision-crafted */}
        <div
          aria-hidden="true"
          className={`wb-watermark pointer-events-none absolute inset-0 z-0 grid translate-y-5 select-none place-items-center overflow-hidden transition-opacity duration-300 ${(mobileLayout ? messages.length > 1 : hasUserMessages) ? 'opacity-25' : ''}`}
        >
          <div className="cockpit-reticle relative grid h-48 w-48 place-items-center rounded-full border border-white/[0.055]">
            <div className="absolute inset-5 animate-ambient-spin rounded-full border border-dashed border-white/[0.08]" />
            <HikvisionLogo height={23} tone="watermark" className="relative opacity-30" />
          </div>
        </div>

        <div className="cockpit-scroll relative z-10 h-full space-y-5 overflow-y-auto px-5 pb-4 pt-2">
        {!mobileLayout && !hasUserMessages && (
          <div className="wb-intro">
            <h2><ApertureMark size={24} className="wb-mark" />{tenant.shortBrandName.split('·').pop()?.trim()}</h2>
            <p>{items.length ? '可继续调整清单，或告诉我现场点位和预算。' : '描述现场点位、数量和预算，或粘贴询价单开始配单。'}</p>
          </div>
        )}
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          if (!mobileLayout && msg.id === 'msg-welcome-1') return null;
          return (
            <motion.div
              key={msg.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: EASE }}
              className={`${isUser ? 'wb-user' : 'wb-answer'} flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
            >
              <div className={`mb-1.5 flex items-center gap-1.5 px-1 ${isUser ? 'flex-row-reverse' : ''}`}>
                {!isUser && <ApertureMark size={14} className="wb-mark text-fog-200" />}
                <span className="text-xs font-medium text-fog-300">{isUser ? '我' : tenant.shortBrandName.split('·').pop()?.trim()}</span>
                <span className="tabular text-xs text-fog-500">
                  {msg.timestamp}
                  {msg.modelBadge ? ` · ${msg.modelBadge}` : ''}
                </span>
              </div>

              <div
                className={`max-w-[94%] px-4 py-3 text-sm leading-[1.65] ${
                  isUser
                    ? 'rounded-[18px] rounded-tr-[6px] bg-fog-50 text-ink-900 shadow-[0_6px_20px_-10px_rgba(255,255,255,0.25)]'
                    : 'rounded-[18px] rounded-tl-[6px] bg-ink-800 text-fog-200 shadow-ink-raised'
                }`}
              >
                <p className="whitespace-pre-line">
                  {msg.content}
                  {msg.isStreaming && (
                    <span className="ml-0.5 inline-block h-3.5 w-[3px] translate-y-0.5 animate-pulse rounded-full bg-signal" />
                  )}
                </p>

                {((msg.actionSummary && msg.actionSummary.length > 0) || (msg.devices && msg.devices.length > 0)) && !msg.isStreaming && (() => {
                  const devices = msg.devices ?? [];
                  const notes = (msg.actionSummary ?? []).filter((act) => !devices.length || !/^(\+\d|设为 |已移除 )/.test(act));
                  return (
                    <div className="mt-3 border-t border-white/[0.06] pt-2.5">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-[10.5px] font-medium tracking-[0.08em] text-fog-500">
                          <span className="h-1.5 w-1.5 rounded-full bg-ok-soft" />
                          已同步至报价画布
                        </span>
                        <button
                          type="button"
                          onClick={() => setMobileTab('quote')}
                          className="-my-2 flex h-9 items-center gap-0.5 px-1 text-[11px] text-fog-400 hover:text-fog-50 lg:hidden"
                        >
                          查看报价单
                          <ArrowUpRight className="h-3 w-3" />
                        </button>
                      </div>
                      {devices.length > 0 && <AgentDeviceStrip devices={devices} />}
                      {notes.length > 0 && (
                        <div className={`flex flex-wrap gap-1.5 ${devices.length ? 'mt-2' : ''}`}>
                          {notes.map((act, i) => (
                            <span
                              key={i}
                              className="inline-flex items-center rounded-md bg-white/[0.04] px-2 py-0.5 font-mono text-[11px] text-fog-200 ring-1 ring-inset ring-white/[0.06]"
                            >
                              {act}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {msg.recommendations && msg.recommendations.length > 0 && !msg.isStreaming && (
                  <div className="mt-3 space-y-2">
                    {msg.recommendations.map((rec) => {
                      const fulfilled = isRecommendationFulfilled(rec);
                      return (
                        <div
                          key={rec.id}
                          className="wb-agent-rec rounded-xl bg-warn/[0.08] p-3 ring-1 ring-inset ring-warn-soft/20"
                        >
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-warn-soft">
                            <Radar className="h-3.5 w-3.5 shrink-0" />
                            {rec.title}
                          </div>
                          <p className="mt-1 text-[11px] leading-snug text-fog-400">{rec.reason}</p>
                          <div className="mt-2">
                            <AgentDeviceStrip tone="warn" devices={rec.items} />
                          </div>
                          <div className="mt-2.5">
                            {fulfilled ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ok-soft">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                已补齐至右侧报价单
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleFulfillRecommendation(rec)}
                                className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-white/[0.07] text-xs font-medium text-fog-50 transition-colors hover:bg-white/[0.11] active:scale-[0.99]"
                              >
                                <PlusCircle className="h-3.5 w-3.5 text-warn-soft" />
                                一键补齐推荐配件
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </motion.div>
          );
        })}

        {!mobileLayout && !hasUserMessages && items.length > 0 && <QuoteSuggestion />}
        <AnimatePresence>
          {isAgentThinking && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="flex w-fit items-center gap-2.5 rounded-[18px] rounded-tl-[6px] bg-ink-800 px-3.5 py-2.5 shadow-ink-raised"
            >
              <ApertureMark size={16} spin className="text-fog-200" />
              <span className="bg-gradient-to-r from-fog-500 via-fog-50 to-fog-500 bg-[length:200%_100%] bg-clip-text text-xs text-transparent animate-shimmer">
                {thinkingLabel}
              </span>
            </motion.div>
          )}
        </AnimatePresence>

        <div ref={scrollEndRef} />
        </div>
      </div>

      {/* Composer */}
      <div className="wb-composer shrink-0 px-3 pb-2">
        <div className="rounded-[18px] bg-ink-800 shadow-ink-raised">
          {quickCapsules.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => mobileLayout ? setMobileQuickOverride(!quickExpanded) : setShowQuick(!quickExpanded)}
                className="flex w-full items-center justify-between px-3.5 py-2.5 text-left"
                aria-expanded={quickExpanded}
              >
                <span className="flex items-center gap-1.5 text-[11px] font-medium text-fog-400">
                  <Sparkles className="h-3 w-3 text-signal" />
                  高频实战指令
                  <span className="font-mono text-fog-600">{quickCapsules.length}</span>
                </span>
                {mobileLayout && <span className="ml-auto mr-2"><AttachmentClock controls={attachments} /></span>}
                <ChevronDown
                  className={`h-3.5 w-3.5 text-fog-500 transition-transform duration-300 ${quickExpanded ? 'rotate-180' : ''}`}
                />
              </button>
              <AnimatePresence initial={false}>
                {quickExpanded && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.32, ease: EASE }}
                    className="overflow-hidden"
                  >
                    <div className="quick-list mx-2 mb-2 lg:max-h-[24vh] lg:overflow-y-auto divide-y divide-white/[0.05] overflow-hidden rounded-xl bg-black/20 ring-1 ring-inset ring-white/[0.04]">
                      {quickCapsules.map((capsule, idx) => (
                        <button
                          key={idx}
                          type="button"
                          disabled={isAgentThinking || voice.busy}
                          onClick={() => handleSend(capsule)}
                          className="group flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-white/[0.04] disabled:opacity-40"
                        >
                          <span className="font-mono text-[10px] text-fog-600">{String(idx + 1).padStart(2, '0')}</span>
                          <span className="min-w-0 flex-1 truncate text-xs text-fog-200 group-hover:text-fog-50">
                            {capsule}
                          </span>
                          <CornerDownLeft className="h-3 w-3 shrink-0 text-fog-600 transition-colors group-hover:text-signal" />
                        </button>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            onPaste={attachments.paste}
            className={`p-1.5 pl-2 lg:pl-3.5 ${quickCapsules.length > 0 ? 'border-t border-white/[0.05]' : ''}`}
          >
            <VoiceRecorderStatus voice={voice} />
            <AttachmentChips controls={attachments} />
            <div className="flex items-center gap-1.5 lg:flex-wrap lg:gap-2">
              <div className="lg:order-2"><AttachmentControls controls={attachments} voice={voice} /></div>
            {!mobileLayout ? (
              <textarea ref={desktopInput} rows={2} value={input} disabled={isAgentThinking}
                aria-label="智能配单需求" placeholder="输入需求或粘贴询价单…"
                onChange={(event) => { setInput(event.target.value); attachments.resetClock(); }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }} />
            ) : <input
              ref={inputRef}
              onFocus={() => setMobileQuickOverride(false)}
              aria-label="智能配单需求"
              type="text"
              value={input}
              onChange={(e) => { setInput(e.target.value); attachments.resetClock(); }}
              disabled={isAgentThinking}
              placeholder="输入配单需求…"
              className="h-10 min-w-0 flex-1 bg-transparent text-[13px] text-fog-50 placeholder:text-fog-500 focus:outline-none disabled:opacity-50 lg:order-1 lg:basis-full"
            />}
            <VoiceRecorderButton voice={voice} disabled={isAgentThinking || attachments.preparing} className="lg:order-3 lg:ml-auto" />
            {(!mobileLayout || !quickCapsules.length) && <div className="lg:order-2"><AttachmentClock controls={attachments} /></div>}
            <button
              type="submit"
              disabled={(!input.trim() && !attachments.files.length) || isAgentThinking || attachments.preparing || voice.busy}
              aria-label="发送指令"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-signal text-white shadow-[0_4px_14px_-4px_rgba(229,50,45,0.7)] transition-all duration-200 hover:bg-signal-soft active:scale-95 disabled:bg-white/[0.06] disabled:text-fog-600 disabled:shadow-none lg:order-4 lg:h-9 lg:w-9"
            >
              {isAgentThinking ? (
                <ApertureMark size={16} spin className="text-fog-400" />
              ) : (
                <ArrowUp className="h-4 w-4" strokeWidth={2.4} />
              )}
            </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
