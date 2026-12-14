import { useEffect, useRef, useState, type MouseEvent, type KeyboardEvent } from 'react';
import { resolveProductImage } from '../../services/productImages';
import { useInspectorStore, type InspectTarget } from '../../store/useInspectorStore';
import type { ProductCategory } from '../../types/quote';
import { CategoryGlyph } from './CategoryGlyph';

type Tone = 'paper' | 'ink';

export interface ProductThumbProps {
  productId?: string;
  model: string;
  name: string;
  category: ProductCategory;
  image?: string;
  specs?: string;
  unit?: string;
  isCustom?: boolean;
  quantity?: number;
  /** Rendered square edge in px. */
  size: number;
  tone?: Tone;
  /** Opens the product inspector on click. Default true. */
  inspectable?: boolean;
  className?: string;
}

/**
 * The single product display stage used everywhere a product appears.
 * Fixed square frame + white bench + object-contain, so a 2:1 barrier arm or a
 * bullet camera lens is never cropped and rows never reflow while images load.
 */
export function ProductThumb({
  productId, model, name, category, image, specs, unit, isCustom, quantity,
  size, tone = 'paper', inspectable = true, className = '',
}: ProductThumbProps) {
  const src = isCustom ? undefined : resolveProductImage({ productId, model, image });
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>(src ? 'loading' : 'failed');
  const imgRef = useRef<HTMLImageElement>(null);
  const inspect = useInspectorStore((s) => s.inspect);

  useEffect(() => {
    if (!src) { setState('failed'); return; }
    const img = imgRef.current;
    setState(img?.complete && img.naturalWidth > 0 ? 'ready' : 'loading');
  }, [src]);

  const pad = size >= 52 ? 5 : size >= 40 ? 4 : 3;
  const radius = size >= 52 ? 12 : size >= 40 ? 10 : 8;
  const frame = tone === 'ink'
    ? 'bg-[#EEEEEC] ring-1 ring-white/[0.10] shadow-[0_1px_0_rgba(255,255,255,0.06)_inset]'
    : 'bg-white ring-1 ring-black/[0.07] shadow-[0_1px_2px_rgba(15,17,19,0.05)]';

  const stage = (
    <span
      className={`relative grid aspect-square shrink-0 place-items-center overflow-hidden ${frame} ${className}`}
      style={{ width: size, height: size, borderRadius: radius, padding: pad }}
    >
      {state !== 'ready' && (
        <CategoryGlyph
          category={category}
          className={`h-[58%] w-[58%] ${tone === 'ink' ? 'text-graphite-500' : 'text-graphite-400'} ${state === 'loading' ? 'opacity-40' : 'opacity-80'}`}
        />
      )}
      {src && state !== 'failed' && (
        <img
          ref={imgRef}
          src={src}
          alt={`${model} ${name}`}
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={() => setState('ready')}
          onError={() => setState('failed')}
          className={`absolute h-full w-full select-none object-contain transition-[opacity,transform] duration-300 ease-out-expo ${
            state === 'ready' ? 'opacity-100' : 'opacity-0'
          } ${tone === 'ink' ? 'brightness-[0.94] contrast-[1.02]' : ''} ${inspectable ? 'group-hover/thumb:scale-[1.06]' : ''}`}
          style={{ inset: 0, padding: pad }}
        />
      )}
    </span>
  );

  if (!inspectable) return stage;

  const open = (event: MouseEvent | KeyboardEvent) => {
    event.stopPropagation();
    inspect({ productId, model, name, category, specs, unit, image: src, isCustom, quantity } satisfies InspectTarget);
  };

  return (
    <button
      type="button"
      onClick={open}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); }}
      aria-label={`查看 ${model} 产品详情`}
      title="查看产品大图与参数"
      className="group/thumb shrink-0 cursor-zoom-in rounded-[12px] transition-transform duration-150 active:scale-95"
    >
      {stage}
    </button>
  );
}
