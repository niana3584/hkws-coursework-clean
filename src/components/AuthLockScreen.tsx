import { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Eye, EyeOff, KeyRound, Loader2, ShieldAlert } from 'lucide-react';
import { ApiClientError } from '../services/apiClient';
import { useAppConfigStore } from '../store/useAppConfigStore';
import { ApertureMark } from './ui/ApertureMark';
import { CornerMarks } from './ui/CornerMarks';
import { HikvisionLogo } from './ui/HikvisionLogo';

const EASE = [0.16, 1, 0.3, 1] as const;

export function AuthLockScreen() {
  const { tenant, vendorName, version, license, loginWithCode } = useAppConfigStore();

  const [accessCode, setAccessCode] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [shakeKey, setShakeKey] = useState(0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = accessCode.trim();
    if (!trimmed || isSubmitting) return;

    setErrorMsg('');
    setIsSubmitting(true);
    try {
      await loginWithCode(trimmed);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : '登录验证失败，请稍后重试');
      setShakeKey((k) => k + 1);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="ink-spotlight grain relative flex min-h-[100dvh] w-screen select-none flex-col justify-between overflow-hidden px-5 py-5 text-fog-50">
      {/* Top status rail */}
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <div className="flex items-center gap-2 text-fog-500">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-signal opacity-60" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-signal" />
          </span>
          <span className="eyebrow">{tenant.englishBadge}</span>
        </div>
        {license.edition && (
          <span className="rounded-full bg-white/[0.04] px-2.5 py-1 text-[10px] font-medium text-fog-400 ring-1 ring-inset ring-white/[0.07]">
            {license.edition}
          </span>
        )}
      </div>

      {/* Centre */}
      <div className="flex flex-1 items-center justify-center py-10">
        <div className="w-full max-w-[400px]">
          <motion.div
            initial={{ opacity: 0, scale: 0.8, rotate: -60 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={{ duration: 1.1, ease: EASE }}
            className="mx-auto mb-7 flex w-fit"
          >
            <ApertureMark size={64} live className="text-fog-50" bladeOpacity={0.42} />
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.15, ease: EASE }}
            className="text-center"
          >
            <h1 className="text-[30px] font-semibold leading-tight text-fog-50 sm:text-[34px]">
              {tenant.shortBrandName}
            </h1>
            <p className="mt-2.5 text-sm text-fog-300">{tenant.companyName}</p>
            <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-white/[0.04] px-3 py-1 ring-1 ring-inset ring-white/[0.08]">
              <HikvisionLogo height={12} tone="dark" />
              <span className="h-2.5 w-px bg-white/15" />
              <span className="text-xs font-medium text-fog-300">一级经销</span>
            </div>
          </motion.div>

          <motion.form
            onSubmit={handleSubmit}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.28, ease: EASE }}
            className="relative mt-9 rounded-xl3 bg-ink-850/80 p-1.5 shadow-ink-float backdrop-blur-xl"
          >
            <CornerMarks tone="ink" offset={-6} size={8} />
            <label htmlFor="access-code" className="sr-only">
              企业内部访问口令
            </label>
            <motion.div
              key={shakeKey}
              animate={shakeKey ? { x: [0, -8, 7, -5, 3, 0] } : undefined}
              transition={{ duration: 0.42 }}
              className={`flex h-[52px] items-center gap-2 rounded-[14px] bg-ink-750 pl-4 pr-1.5 ring-1 ring-inset transition-shadow ${
                errorMsg ? 'ring-signal/50' : 'ring-white/[0.07] focus-within:ring-white/[0.2]'
              }`}
            >
              <KeyRound className="h-4 w-4 shrink-0 text-fog-500" />
              <input
                id="access-code"
                type={showCode ? 'text' : 'password'}
                value={accessCode}
                maxLength={128}
                aria-invalid={Boolean(errorMsg)}
                aria-describedby={errorMsg ? 'access-code-error' : undefined}
                onChange={(e) => {
                  setAccessCode(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                autoFocus
                autoComplete="current-password"
                placeholder="企业内部访问口令"
                className="h-full min-w-0 flex-1 bg-transparent font-mono text-[15px] tracking-wide text-fog-50 placeholder:font-sans placeholder:tracking-normal placeholder:text-fog-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowCode((v) => !v)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-fog-500 transition-colors hover:text-fog-50"
                aria-label={showCode ? '隐藏口令' : '显示口令'}
              >
                {showCode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
              <button
                type="submit"
                disabled={!accessCode.trim() || isSubmitting}
                aria-label="解锁进入报价工作台"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-fog-50 text-ink-900 shadow-[0_2px_10px_rgba(255,255,255,0.12)] transition-all duration-200 hover:bg-white active:scale-95 disabled:bg-white/[0.08] disabled:text-fog-500 disabled:shadow-none"
              >
                {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
              </button>
            </motion.div>
          </motion.form>

          <div className="mt-4 min-h-[40px]">
            {errorMsg ? (
              <motion.div
                id="access-code-error"
                role="alert"
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-center justify-center gap-1.5 text-xs text-signal-soft"
              >
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                <span>{errorMsg}</span>
              </motion.div>
            ) : (
              <p className="text-center text-xs leading-relaxed text-fog-400">
                {isSubmitting ? '正在校验安全签名…' : '本系统包含企业内部批发底价与毛利核算数据，仅限授权人员访问'}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Bottom-edge micro-engraving */}
      <footer className="pb-0.5 text-center">
        <span className="text-xs text-fog-500">
          {vendorName} · {version}
        </span>
      </footer>
    </div>
  );
}
