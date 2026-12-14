import { ChevronRight, CircleUserRound, Cloud, CloudAlert, Folder, History, MonitorPlay, Plus } from 'lucide-react';
import type { ToolPanel } from './QuoteTools';
import { WorkbenchMenu } from './WorkbenchMenu';
import { isQuoteDirty, saveActiveQuote } from '../services/quoteDraftService';
import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Eye, EyeOff, FilePlus2, LogOut, PenLine, ShieldCheck } from 'lucide-react';
import { useAppConfigStore } from '../store/useAppConfigStore';
import { useQuoteStore } from '../store/useQuoteStore';
import { useToastStore } from '../store/useToastStore';
import { ApertureMark } from './ui/ApertureMark';
import { HikvisionLogo } from './ui/HikvisionLogo';

const SPRING = { type: 'spring', stiffness: 520, damping: 40, mass: 0.8 } as const;

/** Maps the save label from QuoteTools onto a visual state for the status pill. */
function saveState(label: string) {
  if (label === '已保存') return 'saved';
  if (label === '保存中…' || label === '读取中…') return 'busy';
  if (label === '版本冲突' || label === '保存失败') return 'error';
  return 'dirty';
}

export function Header({ saveLabel, openTools }: { saveLabel: string; openTools: (panel: ToolPanel) => void }) {
  const {
    projectName,
    quoteNo,
    isPrivacyMode,
    items,
    setProjectName,
    togglePrivacyMode,
    resetBlankQuote,
  } = useQuoteStore();
  const { tenant, license, logoutSession } = useAppConfigStore();
  const pushToast = useToastStore((s) => s.pushToast);

  const [isEditingName, setIsEditingName] = useState(false);
  const [draftName, setDraftName] = useState(projectName);
  const [confirmingNew, setConfirmingNew] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraftName(projectName);
  }, [projectName]);

  useEffect(() => {
    if (isEditingName) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isEditingName]);

  const commitName = () => {
    const trimmed = draftName.trim();
    if (trimmed) {
      setProjectName(trimmed);
    } else {
      setDraftName(projectName);
    }
    setIsEditingName(false);
  };

  const handleNewBlankClick = async () => {
    const saveBeforeClearing = async () => {
      if (isQuoteDirty(useQuoteStore.getState())) await saveActiveQuote();
      resetBlankQuote();
    };
    if (items.length === 0) {
      try { await saveBeforeClearing(); } catch { pushToast('当前报价未保存，请先在报价工具处理', 'warning'); return; }
      pushToast('已为您初始化全新空白报价单', 'info');
      return;
    }
    if (!confirmingNew) {
      setConfirmingNew(true);
      setTimeout(() => setConfirmingNew(false), 3800);
      return;
    }
    try { await saveBeforeClearing(); } catch { pushToast('当前报价未保存，请先在报价工具处理', 'warning'); return; }
    setConfirmingNew(false);
    pushToast('已新建空白报价单，可重新配单或手动选品', 'info');
  };

  const handleTogglePrivacy = () => {
    const nextMode = !isPrivacyMode;
    togglePrivacyMode();
    pushToast(
      nextMode ? '隐私快门已闭合 · 底价与毛利已全部隐藏' : '隐私快门已打开 · 恢复内部核算态',
      nextMode ? 'info' : 'success'
    );
  };

  const handleLogout = async () => {
    try {
      await logoutSession();
      pushToast('已安全退出并锁屏', 'info');
    } catch {
      pushToast('工作台已锁定，退出请求未获确认，请关闭浏览器或清除此站点的 Cookie', 'warning');
    }
  };

  return (
    <>
    <header className="wb-header hidden lg:flex">
      <div className="wb-brand" title={tenant.companyName}>
        <ApertureMark size={30} live className="text-fog-50" />
        <div className="min-w-0">
          <strong className="block truncate">{tenant.shortBrandName}</strong>
          <span className="block truncate">{tenant.headerSubtitle}</span>
        </div>
        <span className="wb-brand-badge" aria-hidden="true"><HikvisionLogo height={10} tone="dark" /></span>
      </div>
      <div className="wb-project">
        <span className="wb-crumb"><Folder size={15} />报价单</span>
        <ChevronRight size={14} className="wb-crumb-sep" aria-hidden="true" />
        {isEditingName ? (
          <input autoFocus maxLength={200} aria-label="编辑项目名称" value={draftName} onFocus={(event) => event.target.select()}
            onChange={(event) => setDraftName(event.target.value)} onBlur={commitName}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === 'Enter') event.currentTarget.blur();
              if (event.key === 'Escape') { setDraftName(projectName); setIsEditingName(false); }
            }} />
        ) : (
          <button title={`${projectName} · ${quoteNo} · 点击重命名`} className="wb-project-name" onClick={() => setIsEditingName(true)}>
            <span className="truncate">{projectName || '未命名项目'}</span>
            <PenLine size={13} aria-hidden="true" />
          </button>
        )}
        <span className="wb-quote-no" title="报价编号">{quoteNo}</span>
        <button className="wb-save" data-state={saveState(saveLabel)} aria-label={`报价工具 · ${saveLabel}`} title="报价工具 · 查看资料与保存" onClick={() => openTools('overview')}>
          {saveState(saveLabel) === 'saved' ? <Check size={15} /> : saveState(saveLabel) === 'error' ? <CloudAlert size={15} /> : <Cloud size={15} />}
          <span role="status">{saveLabel}</span>
        </button>
      </div>
      <nav className="wb-nav" aria-label="工作台操作">
        <button className="wb-ghost" onClick={() => openTools('history')}><History size={16} />历史记录</button>
        <button className="wb-present" onClick={handleTogglePrivacy} title="一键隐藏底价、系数与毛利，切换为客户可见的报价方案">
          <MonitorPlay size={16} />客户演示
        </button>
        <button className="wb-primary" data-confirm={confirmingNew || undefined} onClick={handleNewBlankClick}>
          <Plus size={16} />{confirmingNew ? '再点一次确认' : '新建报价'}
        </button>
        <WorkbenchMenu className="wb-account" label="账号与退出" trigger={<span className="wb-avatar"><CircleUserRound size={18} /></span>}>
          <div className="wb-account-card">
            <ApertureMark size={28} className="text-graphite-900" />
            <div className="min-w-0">
              <strong className="block truncate">{tenant.companyName}</strong>
              <span className="block truncate">{tenant.shortBrandName}</span>
            </div>
          </div>
          <p className="wb-license"><ShieldCheck size={14} />{license.edition || '企业版'}{license.expiresAt ? ` · 有效至 ${license.expiresAt}` : ' · 长期授权'}</p>
          <button onClick={handleLogout}><LogOut size={16} />退出并锁屏</button>
        </WorkbenchMenu>
      </nav>
    </header>
    <header className="workbench-header lg:hidden relative z-30 flex h-14 shrink-0 lg:h-16 select-none items-center justify-between gap-2 border-b border-white/[0.09] px-3 sm:px-5">
      {/* Subtle top optical red hairline accent */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-signal/50 via-white/[0.08] to-transparent"
      />

      {/* Left · brand + Hikvision emblem + editable project */}
      <div className="flex min-w-0 flex-1 items-center gap-2.5 lg:gap-3.5">
        <div className="flex shrink-0 items-center gap-2.5">
          <ApertureMark size={30} live className="text-fog-50" />
          <div className="hidden flex-col leading-tight sm:flex">
            <div className="flex items-center gap-2">
              <span className="text-[16px] font-semibold text-fog-50">
                {tenant.shortBrandName}
              </span>
            </div>
            <span className="mt-0.5 flex items-center gap-1.5 text-xs text-fog-300">
              <span className="h-1 w-1 rounded-full bg-signal-soft shadow-[0_0_6px_rgba(229,50,45,0.8)]" />
              {tenant.headerSubtitle}
            </span>
          </div>
        </div>

        <div className="hidden h-6 w-px shrink-0 bg-white/[0.08] sm:block" />

        <div className="min-w-0 max-w-md flex-1">
          <p className="truncate text-xs font-semibold leading-4 text-fog-50 sm:hidden">{tenant.shortBrandName}</p>
          {isEditingName ? (
            <div className="flex items-center gap-1.5">
              <input
                ref={inputRef}
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onBlur={commitName}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitName();
                  if (e.key === 'Escape') {
                    setDraftName(projectName);
                    setIsEditingName(false);
                  }
                }}
                className="field-ink h-8 min-w-0 px-2.5 text-[13px] font-medium ring-white/20" maxLength={200}
                placeholder="输入客户或工程项目名称..."
              />
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  commitName();
                }}
                className="btn-ghost-ink h-8 w-8 shrink-0 text-ok-soft"
                title="保存项目名称"
              >
                <Check className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setIsEditingName(true)}
              className="group -ml-2 flex max-w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-white/[0.05]"
              title="点击修改项目 / 客户名称"
            >
              <span className="truncate text-xs font-medium text-fog-300 sm:text-sm sm:text-fog-50">{projectName}</span>
              <PenLine className="hidden h-3.5 w-3.5 shrink-0 text-fog-400 transition-colors group-hover:text-fog-50 sm:block" />
              <span className="hidden shrink-0 font-mono text-[11px] text-fog-500 xl:inline">{quoteNo}</span>
            </button>
          )}
        </div>
      </div>

      {/* Right · privacy shutter + actions */}
      <div className={`shrink-0 items-center gap-1.5 sm:gap-2 ${isEditingName ? 'hidden sm:flex' : 'flex'}`}>
        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1 text-[11px] text-fog-500 md:flex">
            <ShieldCheck className="h-3.5 w-3.5" />
            隐私快门
          </span>
          <button
            type="button"
            onClick={handleTogglePrivacy}
            aria-pressed={isPrivacyMode}
            title="防社死隐私快门：一键隐藏所有批发底价、加价系数与内部毛利"
            className="relative grid h-9 w-[114px] grid-cols-2 items-stretch rounded-xl bg-white/[0.07] p-[3px] text-[11px] font-medium ring-1 ring-inset ring-white/[0.09] sm:w-[164px] sm:text-xs"
          >
            <motion.span
              layout
              transition={SPRING}
              className={`absolute bottom-[3px] top-[3px] w-[calc(50%-3px)] rounded-[8px] ${
                isPrivacyMode
                  ? 'left-1/2 bg-ok shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_0_0_1px_rgba(34,165,90,0.4),0_4px_14px_-4px_rgba(21,128,61,0.7)]'
                  : 'left-[3px] bg-ink-600 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_1px_3px_rgba(0,0,0,0.5)]'
              }`}
            />
            <span
              className={`relative z-10 flex items-center justify-center gap-1 transition-colors ${
                !isPrivacyMode ? 'text-fog-50' : 'text-fog-400'
              }`}
            >
              <Eye className="hidden h-3.5 w-3.5 sm:inline" />
              内部核算
            </span>
            <span
              className={`relative z-10 flex items-center justify-center gap-1 transition-colors ${
                isPrivacyMode ? 'text-white' : 'text-fog-400'
              }`}
            >
              <EyeOff className="hidden h-3.5 w-3.5 sm:inline" />
              客户演示
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={handleNewBlankClick}
          title="清空明细并创建新空白单"
          aria-label={confirmingNew ? '再次点击确认' : '新建空白单'}
          className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-[10px] px-2.5 text-xs font-medium transition-all duration-200 active:scale-[0.97] sm:px-3 ${
            confirmingNew
              ? 'bg-signal text-white shadow-signal-ring'
              : 'bg-white/[0.04] text-fog-200 ring-1 ring-inset ring-white/[0.07] hover:bg-white/[0.08] hover:text-fog-50'
          }`}
        >
          <FilePlus2 className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">{confirmingNew ? '再次点击确认' : '新建空白单'}</span>
        </button>

        <button
          type="button"
          onClick={handleLogout}
          className="btn-ghost-ink h-9 w-9 text-fog-400"
          title="安全退出并锁定工作台"
          aria-label="安全退出"
        >
          <LogOut className="h-3.5 w-3.5" />
        </button>
      </div>
    </header>
    </>
  );
}
