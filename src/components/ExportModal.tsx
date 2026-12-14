import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, Download, FileSpreadsheet, ShieldCheck, X } from 'lucide-react';
import { getApiSessionSignal } from '../services/apiClient';
import { useAppConfigStore } from '../store/useAppConfigStore';
import { computeQuoteMetrics, useQuoteStore } from '../store/useQuoteStore';
import { useToastStore } from '../store/useToastStore';
import { TAX_CONFIG } from '../types/quote';
import { AnimatedMoney } from './ui/AnimatedNumber';
import { HikvisionLogo } from './ui/HikvisionLogo';

export function ExportModal() {
  const {
    isExportModalOpen,
    id: documentId,
    setExportModalOpen,
    projectName,
    customerName: savedCustomerName,
    patchDocument,
    setProjectName,
    quoteNo,
    items,
    taxMode,
    wipeDiscount,
    discountAmount,
  } = useQuoteStore();
  const { tenant, vendorName } = useAppConfigStore();
  const pushToast = useToastStore((s) => s.pushToast);

  const [projTitle, setProjTitle] = useState(projectName);
  const [customerName, setCustomerName] = useState(savedCustomerName);
  const [customerContact, setCustomerContact] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [schemeFeatures, setSchemeFeatures] = useState('');
  const [showCustomerExtras, setShowCustomerExtras] = useState(false);

  const [salesName, setSalesName] = useState(tenant.defaultSalesName);
  const [salesPhone, setSalesPhone] = useState(tenant.defaultSalesPhone);
  const [validDays, setValidDays] = useState(tenant.defaultValidDays || 7);
  const [includeStandardTerms, setIncludeStandardTerms] = useState(true);
  const [termsText, setTermsText] = useState(tenant.standardTerms);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    setCustomerContact('');
    setCustomerPhone('');
    setSchemeFeatures('');
    setShowCustomerExtras(false);
  }, [documentId]);

  useEffect(() => {
    setSalesName(tenant.defaultSalesName);
    setSalesPhone(tenant.defaultSalesPhone);
    setValidDays(tenant.defaultValidDays || 7);
    setTermsText(tenant.standardTerms);
  }, [tenant]);

  useEffect(() => {
    if (isExportModalOpen) {
      setProjTitle(projectName);
      setCustomerName(savedCustomerName);
    }
  }, [isExportModalOpen, projectName, savedCustomerName]);

  const metrics = computeQuoteMetrics(items, taxMode, wipeDiscount, discountAmount);

  const handleConfirmExport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isExporting) return;
    const signal = getApiSessionSignal();
    setIsExporting(true);
    try {
      const finalProjectName = projTitle.trim() || projectName;
      setProjectName(finalProjectName);
      patchDocument({ customerName: customerName.trim().slice(0, 200) });
      const { exportCustomerQuoteExcel } = await import('../utils/excelExporter');
      if (signal.aborted) return;
      await exportCustomerQuoteExcel({
        items,
        taxMode,
        wipeDiscount,
        discountAmount,
        tenant,
        vendorName,
        signal,
        options: {
          projectName: finalProjectName,
          customerName: customerName.trim(),
          customerContact: customerContact.trim(),
          customerPhone: customerPhone.trim(),
          schemeFeatures: schemeFeatures.trim(),
          quoteNo,
          salesName: salesName.trim() || tenant.defaultSalesName || '销售顾问',
          salesPhone: salesPhone.trim() || '',
          validDays: Math.max(1, validDays || 7),
          includeStandardTerms,
          termsText,
        },
      });
      if (signal.aborted) return;
      setExportModalOpen(false);
      pushToast('已导出标准 12 列海康配单排版报价单 (.xlsx)，含实时计算公式', 'success');
    } catch {
      if (!signal.aborted) pushToast('Excel 生成失败，请重试', 'warning');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <AnimatePresence>
      {isExportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setExportModalOpen(false)}
            className="fixed inset-0 bg-ink-950/80"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            role="dialog" aria-modal="true" aria-label="导出客户正式报价单" className="relative z-10 flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-xl3 bg-white shadow-float"
          >
            {/* Dark Optical Header */}
            <div className="grain flex shrink-0 items-center justify-between bg-ink-900 px-5 py-3.5 text-fog-50">
              <div className="flex items-center gap-2.5">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-white/[0.06] ring-1 ring-inset ring-white/[0.08]">
                  <FileSpreadsheet className="h-4 w-4 text-signal" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold tracking-[-0.01em]">
                    导出客户正式报价单 (.xlsx)
                  </h3>
                  <p className="font-mono text-xs text-fog-200">
                    {quoteNo} · 企业标准 12 列红头报价模板
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <HikvisionLogo height={11} tone="dark" className="hidden opacity-85 sm:block" />
                <button
                  type="button"
                  onClick={() => setExportModalOpen(false)}
                  className="btn-ghost-ink h-8 w-8 rounded-full text-fog-400"
                  aria-label="关闭弹窗"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <form onSubmit={handleConfirmExport} className="canvas-scroll space-y-3.5 overflow-y-auto p-5">
              {/* Desensitization Assurance Strip */}
              <div className="flex items-center gap-2 rounded-xl bg-ok/[0.08] px-3.5 py-2 text-xs font-medium text-ok ring-1 ring-inset ring-ok/20">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>防泄密校验通过：自动剔除底价、系数与毛利，按公司标准 12 列格式生成</span>
              </div>

              {/* Project Name & Customer Name */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-graphite-900">
                    项目名称 <span className="text-signal">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={projTitle}
                    onChange={(e) => setProjTitle(e.target.value)}
                    placeholder="如：某小区出入口更新"
                    className="field-paper h-9 text-xs sm:text-[13px]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-graphite-900">
                    客户名称（选填）
                  </label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="如：某物业服务公司"
                    className="field-paper h-9 text-xs sm:text-[13px]"
                  />
                </div>
              </div>

              {/* Optional Customer Contact & Scheme Features */}
              <div className="rounded-xl bg-paper-100/80 px-3 py-2 ring-1 ring-inset ring-black/[0.05]">
                <button
                  type="button"
                  onClick={() => setShowCustomerExtras((v) => !v)}
                  className="flex w-full items-center justify-between text-left text-xs font-medium text-graphite-700"
                >
                  <span>补充客户联系人、电话与方案特色（选填，对应表头左栏）</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-graphite-400 transition-transform duration-200 ${
                      showCustomerExtras ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                <AnimatePresence initial={false}>
                  {showCustomerExtras && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="overflow-hidden"
                    >
                      <div className="mt-2.5 space-y-2.5 border-t border-black/[0.06] pt-2.5">
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          <input
                            type="text"
                            value={customerContact}
                            onChange={(e) => setCustomerContact(e.target.value)}
                            placeholder="客户联系人（如：王主任）"
                            className="field-paper h-8 bg-white text-xs"
                          />
                          <input
                            type="text"
                            value={customerPhone}
                            onChange={(e) => setCustomerPhone(e.target.value)}
                            placeholder="客户联系电话"
                            className="field-paper h-8 bg-white font-mono text-xs tabular-nums"
                          />
                        </div>
                        <input
                          type="text"
                          value={schemeFeatures}
                          onChange={(e) => setSchemeFeatures(e.target.value)}
                          placeholder="方案特色（如：海康原厂正品 · 免切地感防砸 · 本地2小时驻点维保）"
                          className="field-paper h-8 bg-white text-xs"
                        />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Salesperson & Phone */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-graphite-900">
                    我方联系人
                  </label>
                  <input
                    type="text"
                    value={salesName}
                    onChange={(e) => setSalesName(e.target.value)}
                    className="field-paper h-9 text-xs sm:text-[13px]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-graphite-900">
                    我方联系电话
                  </label>
                  <input
                    type="text"
                    value={salesPhone}
                    onChange={(e) => setSalesPhone(e.target.value)}
                    className="field-paper h-9 font-mono text-xs tabular-nums sm:text-[13px]"
                  />
                </div>
              </div>

              {/* Validity Days */}
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-graphite-900">
                  报价有效期（天）
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={180}
                    value={validDays}
                    onChange={(e) => setValidDays(parseInt(e.target.value, 10) || 7)}
                    className="field-paper h-8 w-20 font-mono text-xs tabular-nums sm:text-[13px]"
                  />
                  <div className="flex items-center gap-1.5">
                    {[7, 15, 30].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setValidDays(d)}
                        className={`h-8 rounded-[9px] px-3 font-mono text-xs font-medium transition-all ${
                          validDays === d
                            ? 'bg-graphite-900 text-white shadow-sm'
                            : 'bg-paper-100 text-graphite-500 ring-1 ring-inset ring-black/[0.06] hover:bg-paper-200 hover:text-graphite-900'
                        }`}
                      >
                        {d}天
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Standard Engineering Terms -> 报价说明 */}
              <div className="space-y-1.5 pt-0.5">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={includeStandardTerms}
                  onClick={() => setIncludeStandardTerms((v) => !v)}
                  className="flex select-none items-center gap-2 text-left"
                >
                  <span
                    className={`grid h-[18px] w-[18px] place-items-center rounded-[6px] transition-colors ${
                      includeStandardTerms
                        ? 'bg-graphite-900 text-white'
                        : 'bg-paper-100 ring-1 ring-inset ring-black/[0.16]'
                    }`}
                  >
                    {includeStandardTerms && <Check className="h-3 w-3" strokeWidth={2.6} />}
                  </span>
                  <span className="text-xs font-semibold text-graphite-900">
                    填写表头「报价说明」条款
                  </span>
                </button>
                {includeStandardTerms && (
                  <textarea
                    rows={2}
                    value={termsText}
                    onChange={(e) => setTermsText(e.target.value)}
                    placeholder="如：光纤等耗材按实际使用进行结算…"
                    className="w-full resize-none rounded-[10px] bg-paper-100 p-2.5 text-xs leading-relaxed text-graphite-700 ring-1 ring-inset ring-black/[0.06] transition-all focus:bg-white focus:text-graphite-900 focus:outline-none focus:ring-2 focus:ring-graphite-900/80"
                  />
                )}
              </div>

              {/* Bottom Summary & Action */}
              <div className="flex flex-col justify-between gap-3 border-t border-black/[0.06] pt-3 sm:flex-row sm:items-center">
                <div className="text-xs text-graphite-500">
                  <span>{TAX_CONFIG[taxMode].shortLabel} · 总售价 </span>
                  <AnimatedMoney
                    value={metrics.finalTotal}
                    className="ml-1 text-base font-bold text-graphite-900"
                  />
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setExportModalOpen(false)}
                    className="btn-paper h-9 px-3.5"
                  >
                    取消
                  </button>
                  <button type="submit" disabled={isExporting} className="btn-ink h-9 px-4">
                    <Download className="h-3.5 w-3.5 text-signal-soft" />
                    <span>{isExporting ? '正在生成表格…' : '确认导出客户报价单 (.xlsx)'}</span>
                  </button>
                </div>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
