import { QuoteTools, type ToolPanel } from './components/QuoteTools';
import { MobileQuoteActions } from './components/MobileQuoteControls';
import { useEffect, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import { PanelLeftClose, PanelLeftOpen, RotateCw, LogOut } from 'lucide-react';
import { AuthLockScreen } from './components/AuthLockScreen';
import { CatalogDrawer } from './components/CatalogDrawer';
import { ChatPanel } from './components/ChatPanel';
import { ExportModal } from './components/ExportModal';
import { Header } from './components/Header';
import { LicenseExpiredOverlay } from './components/LicenseExpiredOverlay';
import { MobileNav } from './components/MobileNav';
import { ProductInspector } from './components/ProductInspector';
import { QuoteCanvas } from './components/QuoteCanvas';
import { ScriptBox } from './components/ScriptBox';
import { ToastContainer } from './components/ToastContainer';
import { ApertureMark } from './components/ui/ApertureMark';
import { registerApiAuthHandlers } from './services/apiClient';
import { loadAuthenticatedCatalog } from './services/catalogService';
import { useAppConfigStore } from './store/useAppConfigStore';
import { useQuoteStore } from './store/useQuoteStore';
import { useToastStore } from './store/useToastStore';
import { LeftWorkspaceTab } from './types/quote';

function FullscreenStatus({
  label,
  caption,
  spinning = true,
  children,
}: {
  label: string;
  caption?: string;
  spinning?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className="ink-spotlight grid h-[100dvh] w-screen select-none place-items-center p-6 text-fog-200">
      <div className="flex flex-col items-center text-center" role="status">
        <ApertureMark size={56} spin={spinning} live className="text-fog-50" />
        <p className="mt-6 text-sm font-medium tracking-wide text-fog-50">{label}</p>
        {caption && <p className="eyebrow mt-2 text-fog-500">{caption}</p>}
        {children}
      </div>
    </div>
  );
}

export function App() {
  const { leftTab, setLeftTab, mobileTab, hydrateWorkspace, isPrivacyMode } = useQuoteStore();

  const {
    authStage,
    isCatalogLoaded,
    vendorName,
    version,
    license,
    bootstrapApp,
    markUnauthorized,
    markLicenseExpired,
    logoutSession,
    setAuthenticatedTenant,
  } = useAppConfigStore();

  const pushToast = useToastStore((s) => s.pushToast);
  const [panel, setPanel] = useState<ToolPanel>(null);
  const [saveLabel, setSaveLabel] = useState('读取中…');
  const [collapsed, setCollapsed] = useState(false);
  const [quickRequest, setQuickRequest] = useState(0);
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [catalogFailed, setCatalogFailed] = useState(false);

  // Some mobile browsers only resize the visual viewport when the keyboard opens.
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    const update = () => {
      if (viewport.scale === 1 && window.innerWidth < 1024 && viewport.height < window.innerHeight - 80) {
        root.style.setProperty('--wb-visible-height', `${viewport.height}px`);
      } else {
        root.style.removeProperty('--wb-visible-height');
      }
    };
    update();
    viewport.addEventListener('resize', update);
    return () => {
      viewport.removeEventListener('resize', update);
      root.style.removeProperty('--wb-visible-height');
    };
  }, []);

  useEffect(() => {
    registerApiAuthHandlers({ onUnauthorized: markUnauthorized, onLicenseExpired: markLicenseExpired });
    void bootstrapApp();
  }, [bootstrapApp, markLicenseExpired, markUnauthorized]);

  useEffect(() => {
    if (authStage !== 'authenticated') return;

    setCatalogFailed(false);
    const controller = new AbortController();
    (async () => {
      try {
        const data = await loadAuthenticatedCatalog(controller.signal);
        if (controller.signal.aborted || useAppConfigStore.getState().authStage !== 'authenticated') return;
        hydrateWorkspace({
          tenant: data.tenant,
          catalogItems: data.items,
          initialPreloadItems: data.initialPreloadItems,
        });
        setAuthenticatedTenant(data.tenant);
      } catch {
        if (!controller.signal.aborted && useAppConfigStore.getState().authStage === 'authenticated') {
          setCatalogFailed(true);
        }
      }
    })();

    return () => controller.abort();
  }, [authStage, catalogAttempt, hydrateWorkspace, setAuthenticatedTenant]);

  const openQuick = () => {
    setCollapsed(false);
    setLeftTab('agent');
    setQuickRequest((request) => request + 1);
  };

  const openAgent = () => {
    setCollapsed(false);
    setLeftTab('agent');
    useQuoteStore.getState().setMobileTab('agent');
    requestAnimationFrame(() => {
      const field = Array.from(document.querySelectorAll<HTMLElement>('[aria-label="智能配单需求"]')).find((el) => el.offsetParent !== null);
      field?.focus();
    });
  };

  let content: React.ReactNode;

  if (license.isExpired) {
    content = <LicenseExpiredOverlay />;
  } else if (authStage === 'booting') {
    content = <FullscreenStatus label="正在校准光学工作台" caption="Initializing workbench" />;
  } else if (authStage === 'locked') {
    content = <AuthLockScreen />;
  } else if (!isCatalogLoaded) {
    content = (
      <FullscreenStatus
        label={catalogFailed ? '商品目录加载失败' : '正在同步企业商品目录'}
        caption={catalogFailed ? 'Catalog sync failed' : 'Syncing private catalog'}
        spinning={!catalogFailed}
      >
        {catalogFailed && (
          <div className="mt-6 flex justify-center gap-2.5">
            <button
              type="button"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-fog-50 px-4 text-xs font-semibold text-ink-900 transition-transform active:scale-[0.97]"
              onClick={() => setCatalogAttempt((n) => n + 1)}
            >
              <RotateCw className="h-3.5 w-3.5" />
              重试
            </button>
            <button
              type="button"
              className="btn-ghost-ink h-9 rounded-full px-4"
              onClick={() => {
                void logoutSession().catch(() => pushToast('退出请求未获确认，请清除此站点的 Cookie', 'warning'));
              }}
            >
              <LogOut className="h-3.5 w-3.5" />
              退出
            </button>
          </div>
        )}
      </FullscreenStatus>
    );
  } else {
    content = (
      <div className="wb-shell flex h-[100dvh] w-screen flex-col overflow-hidden bg-ink-900">
        {!isPrivacyMode && <Header saveLabel={saveLabel} openTools={setPanel} />}

        <main className="flex min-h-0 flex-1 overflow-hidden">
          {!isPrivacyMode && <section id="ai-workspace" className={`ai-rail workbench-ink grain h-full w-full flex-col ${collapsed ? 'lg:hidden' : 'lg:flex'} ${mobileTab === 'quote' ? 'hidden' : 'flex'}`}>
            <div className="rail-tabs hidden lg:flex">
              <div role="tablist" aria-label="左侧工作区" className="flex gap-8">
                {(['agent', 'scripts'] as LeftWorkspaceTab[]).map((tab) => (
                  <button key={tab} type="button" role="tab" id={`tab-${tab}`} aria-selected={leftTab === tab}
                    aria-controls={`pane-${tab}`} tabIndex={leftTab === tab ? 0 : -1}
                    onClick={() => setLeftTab(tab)}
                    onKeyDown={(event) => {
                      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
                      event.preventDefault();
                      const next = tab === 'agent' ? 'scripts' : 'agent';
                      setLeftTab(next);
                      document.getElementById('tab-' + next)?.focus();
                    }}>
                    {tab === 'agent' ? '智能配单' : '销售助手'}
                  </button>
                ))}
              </div>
              <button type="button" className="rail-toggle" aria-label="折叠侧栏" title="折叠侧栏" onClick={() => setCollapsed(true)}>
                <PanelLeftClose size={18} />
              </button>
            </div>

            <div className="min-h-0 flex-1">
              <div id="pane-agent" role="tabpanel" aria-labelledby="tab-agent" className={`h-full ${mobileTab === 'agent' ? 'block' : 'hidden'} ${leftTab === 'agent' ? 'lg:block' : 'lg:hidden'}`}>
                <ChatPanel quickRequest={quickRequest} />
              </div>
              <div id="pane-scripts" role="tabpanel" aria-labelledby="tab-scripts" className={`h-full ${mobileTab === 'scripts' ? 'block' : 'hidden'} ${leftTab === 'scripts' ? 'lg:block' : 'lg:hidden'}`}>
                <ScriptBox />
              </div>
            </div>

            <footer className="rail-credit hidden lg:block">
              {vendorName} · <span className="tabular">{version}</span>
            </footer>
          </section>}

          {!isPrivacyMode && collapsed && <button type="button" aria-label="展开侧栏" title="展开侧栏"
            className="rail-open hidden lg:grid" onClick={() => setCollapsed(false)}><PanelLeftOpen size={18} /></button>}
          <section className={`h-full min-w-0 flex-1 ${isPrivacyMode || mobileTab === 'quote' ? 'flex flex-col' : 'hidden lg:flex lg:flex-col'}`}>
            <div hidden={isPrivacyMode} className="border-b border-black/10 bg-paper-200 px-2.5 text-xs lg:hidden">
              <div className="mobile-quote-actions flex h-11 items-center gap-1.5 overflow-x-auto whitespace-nowrap [scrollbar-width:none] lg:block lg:h-auto lg:overflow-visible lg:whitespace-normal">
                <QuoteTools panel={panel} setPanel={setPanel} onSaveLabel={setSaveLabel} /><MobileQuoteActions />
              </div>
            </div>
            <div className="min-h-0 flex-1"><QuoteCanvas openTools={setPanel} openQuick={openQuick} openAgent={openAgent} /></div>
          </section>
        </main>

        {!isPrivacyMode && <><MobileNav /><CatalogDrawer /></>}
        <ExportModal />
        <ProductInspector />
      </div>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      {content}
      {!isPrivacyMode && <ToastContainer />}
    </MotionConfig>
  );
}

export default App;
