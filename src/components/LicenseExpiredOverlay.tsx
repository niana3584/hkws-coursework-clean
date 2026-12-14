import { useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Copy, PhoneCall, ShieldAlert } from 'lucide-react';
import { useAppConfigStore } from '../store/useAppConfigStore';
import { ApertureMark } from './ui/ApertureMark';

const EASE = [0.16, 1, 0.3, 1] as const;

export function LicenseExpiredOverlay() {
  const { vendorName, version, license, tenant } = useAppConfigStore();
  const [copied, setCopied] = useState(false);

  if (!license.isExpired) return null;

  const handleCopyContact = async () => {
    if (!license.vendorContact) return;
    try {
      await navigator.clipboard.writeText(license.vendorContact);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard may be unavailable over plain HTTP; contact text stays selectable.
    }
  };

  return (
    <div className="ink-spotlight grain fixed inset-0 z-[100] flex select-none flex-col items-center justify-center p-5 text-fog-50">
      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.7, ease: EASE }}
        className="w-full max-w-[420px]"
      >
        <div className="mb-6 flex flex-col items-center text-center">
          {/* Aperture closed: blades drawn tighter, iris dimmed */}
          <div className="relative">
            <ApertureMark size={56} className="text-fog-400" bladeOpacity={0.7} ringOpacity={0.6} />
            <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-warn-soft ring-4 ring-ink-950" />
          </div>
          <h2 className="mt-5 text-[22px] font-semibold tracking-[-0.02em]">体验授权已到期</h2>
          <p className="mt-1.5 text-[13px] text-fog-400">
            {tenant.shortBrandName} · {license.edition || '商业体验版'}
          </p>
        </div>

        <div className="overflow-hidden rounded-xl3 bg-ink-850/90 shadow-ink-float backdrop-blur-xl">
          <div className="space-y-2 px-5 py-4 text-[13px] leading-relaxed text-fog-200">
            <p>
              当前部署节点的试用 / 授权周期
              {license.expiresAt ? (
                <>
                  （截止至 <span className="font-mono text-fog-50">{license.expiresAt}</span>）
                </>
              ) : null}
              已届满，智能配单与数据服务已自动暂停保护。
            </p>
            <p className="text-fog-500">服务器上的商品目录与客户配置数据均完好保留，续期授权后即刻无缝恢复运行。</p>
          </div>

          <div className="divide-y divide-white/[0.06] border-t border-white/[0.06] bg-white/[0.02]">
            <div className="flex items-center justify-between px-5 py-3 text-[13px]">
              <span className="text-fog-500">技术提供方</span>
              <span className="font-medium tracking-wide text-fog-50">{vendorName}</span>
            </div>

            {license.vendorContact ? (
              <div className="flex items-center justify-between gap-2 px-5 py-3">
                <div className="flex min-w-0 items-center gap-2 text-[13px] text-fog-200">
                  <PhoneCall className="h-3.5 w-3.5 shrink-0 text-ok-soft" />
                  <span className="select-text truncate font-mono">{license.vendorContact}</span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyContact}
                  className="btn-ghost-ink h-8 shrink-0 rounded-full px-3 text-[11px]"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-ok-soft" />
                      已复制
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      复制联系方式
                    </>
                  )}
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 px-5 py-3 text-xs text-fog-500">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                <span>请联系【{vendorName}】专属商务顾问获取正式授权密钥。</span>
              </div>
            )}
          </div>
        </div>

        <div className="pt-6 text-center">
          <span className="font-mono text-[10px] font-light tracking-[0.14em] text-fog-400/40 transition-colors duration-300 hover:text-fog-400/75">
            Engineered by {vendorName} · {version}
          </span>
        </div>
      </motion.div>
    </div>
  );
}
