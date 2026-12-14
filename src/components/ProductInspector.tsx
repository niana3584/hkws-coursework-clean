import { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { resolveCatalogProduct, productBrand } from '../services/productImages';
import { useInspectorStore } from '../store/useInspectorStore';
import { calcCustomerPrice, useQuoteStore } from '../store/useQuoteStore';
import { useToastStore } from '../store/useToastStore';
import { CATEGORY_META } from '../types/quote';
import { Money } from './ui/AnimatedNumber';
import { CategoryGlyph } from './ui/CategoryGlyph';
import { Sheet } from './ui/Sheet';

function splitSpecs(specs: string) {
  return specs
    .split(/[;；\n]+|(?<=。)|(?=【)/)
    .map((part) => part.replace(/^[\s,，、。]+|[\s,，、]+$/g, ''))
    .filter((part) => part.length > 1);
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}

function InspectorStage({ src, alt, category }: { src?: string; alt: string; category: Parameters<typeof CategoryGlyph>[0]['category'] }) {
  const [failed, setFailed] = useState(false);
  const [natural, setNatural] = useState(0);
  return (
    <div className="relative grid aspect-square w-full place-items-center overflow-hidden rounded-[18px] bg-white ring-1 ring-black/[0.06]">
      
      <div aria-hidden className="pointer-events-none absolute inset-x-8 bottom-[14%] h-3 rounded-[50%] bg-black/[0.06] blur-md" />
      {src && !failed ? (
        <img
          src={src}
          alt={alt}
          decoding="async"
          onLoad={(e) => setNatural(e.currentTarget.naturalWidth)}
          onError={() => setFailed(true)}
          className="relative h-auto max-h-[78%] object-contain"
          style={{ width: natural ? `min(78%, ${natural * 2.6}px)` : '78%' }}
        />
      ) : (
        <div className="relative flex flex-col items-center gap-2 text-graphite-300">
          <CategoryGlyph category={category} className="h-16 w-16" />
          <span className="text-[11px] text-graphite-400">暂无产品实拍图</span>
        </div>
      )}
    </div>
  );
}

export function ProductInspector() {
  const target = useInspectorStore((s) => s.target);
  const close = useInspectorStore((s) => s.close);
  const isPrivacyMode = useQuoteStore((s) => s.isPrivacyMode);
  const globalMarkupPercent = useQuoteStore((s) => s.globalMarkupPercent);
  const pushToast = useToastStore((s) => s.pushToast);
  const [copied, setCopied] = useState(false);

  const product = useMemo(() => (target && !target.isCustom ? resolveCatalogProduct(target) : undefined), [target]);
  const specs = target?.specs || product?.specs || '';
  const specList = useMemo(() => splitSpecs(specs), [specs]);
  const unit = target?.unit || product?.unit || '';

  const handleCopy = async () => {
    if (!target) return;
    const ok = await copyText(target.model);
    setCopied(ok);
    if (ok) {
      if (!isPrivacyMode) pushToast(`已复制型号 ${target.model}`, 'success');
      setTimeout(() => setCopied(false), 1600);
    }
  };

  const meta = target ? CATEGORY_META[target.category] : undefined;
  const brand = target ? productBrand(target.model, target.category, target.isCustom) : '';

  return (
    <Sheet
      open={Boolean(target)}
      onClose={() => { setCopied(false); close(); }}
      variant="adaptive"
      maxWidth="max-w-[860px]"
      zIndex="z-[80]"
      title={target ? <span className="line-clamp-1">{target.name}</span> : ''}
      subtitle={target && (
        <span className="flex flex-wrap items-center gap-1.5">
          {brand && <span className="font-medium text-graphite-700">{brand}</span>}
          {brand && <span className="text-graphite-300">/</span>}
          <span>{meta?.label}</span>
        </span>
      )}
    >
      {target && (
        <div className="grid gap-4 pb-2 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)] lg:gap-6">
          <div className="mx-auto w-full max-w-[260px] lg:sticky lg:top-0 lg:max-w-none lg:self-start">
            <InspectorStage key={target.image ?? target.model} src={target.image} alt={`${target.model} ${target.name}`} category={target.category} />
          </div>

          <div className="min-w-0 space-y-4">
            <div className="rounded-xl bg-paper-100/80 p-3 ring-1 ring-inset ring-black/[0.05]">
              <div className="text-[11px] font-medium text-graphite-500">标准型号</div>
              <div className="mt-1 flex items-center gap-2">
                <span className="min-w-0 flex-1 break-all font-mono text-[15px] font-semibold tracking-[-0.01em] text-graphite-900">{target.model}</span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-medium ring-1 ring-inset transition-colors ${
                    copied ? 'bg-ok/10 text-ok ring-ok/25' : 'bg-white text-graphite-700 ring-black/[0.08] hover:text-graphite-900'
                  }`}
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? '已复制' : '复制型号'}
                </button>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
              <div className="rounded-lg px-3 py-2 ring-1 ring-inset ring-black/[0.06]">
                <dt className="text-graphite-500">品类</dt>
                <dd className="mt-0.5 font-medium text-graphite-900">{meta?.shortLabel}</dd>
              </div>
              <div className="rounded-lg px-3 py-2 ring-1 ring-inset ring-black/[0.06]">
                <dt className="text-graphite-500">计价单位</dt>
                <dd className="mt-0.5 font-medium text-graphite-900">{unit || '—'}</dd>
              </div>
              {target.quantity != null && (
                <div className="rounded-lg px-3 py-2 ring-1 ring-inset ring-black/[0.06]">
                  <dt className="text-graphite-500">本单数量</dt>
                  <dd className="mt-0.5 font-mono font-semibold tabular-nums text-graphite-900">{target.quantity}{unit}</dd>
                </div>
              )}
              {!isPrivacyMode && product && (
                <div className="col-span-2 flex items-center justify-between gap-3 rounded-lg bg-graphite-900 px-3 py-2 text-white sm:col-span-3">
                  <dt className="text-fog-400">底价参考（内部）</dt>
                  <dd className="flex items-baseline gap-3">
                    <Money value={product.wholesalePrice} className="text-sm font-semibold" />
                    <span className="text-[11px] text-fog-400">按 {globalMarkupPercent}% ≈ <Money value={calcCustomerPrice(product.wholesalePrice, globalMarkupPercent)} className="text-fog-50" /></span>
                  </dd>
                </div>
              )}
            </dl>

            <section>
              <h3 className="text-[11px] font-medium text-graphite-500">规格参数</h3>
              {specList.length > 0 ? (
                <ul className="mt-2 space-y-1.5 text-[13px] leading-relaxed text-graphite-700">
                  {specList.map((line, i) => (
                    <li key={i} className="flex gap-2">
                      <span aria-hidden className="mt-[9px] h-1 w-1 shrink-0 rounded-full bg-graphite-300" />
                      <span className="min-w-0 break-words">{line}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-graphite-400">暂无规格参数</p>
              )}
            </section>
          </div>
        </div>
      )}
    </Sheet>
  );
}
