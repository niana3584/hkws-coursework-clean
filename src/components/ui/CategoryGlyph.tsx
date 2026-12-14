import type { ProductCategory } from '../../types/quote';

/**
 * Minimal line glyphs for each product family, drawn on a 24-unit grid.
 * Used as the graceful fallback when a product image is missing or fails to load.
 */
export function CategoryGlyph({ category, className = '' }: { category: ProductCategory; className?: string }) {
  const common = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.4,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
    'aria-hidden': true,
  };
  switch (category) {
    case 'barrier':
      // Barrier cabinet with a lifted boom arm
      return (
        <svg {...common}>
          <rect x="3.5" y="10" width="5" height="10" rx="1" />
          <path d="M6 10V7.5" />
          <circle cx="6" cy="6.5" r="1" />
          <path d="M7 6.2 20.5 3.5" />
          <path d="M2.5 20h19" />
          <path d="M11 5.6v1.2M14.5 4.9v1.2M18 4.2v1.2" strokeWidth={1.1} />
        </svg>
      );
    case 'cctv':
      // Bullet camera on a wall bracket
      return (
        <svg {...common}>
          <path d="M4 8.5 16.5 6a1 1 0 0 1 1.2.8l.9 4.3a1 1 0 0 1-.8 1.2L5.3 14.8a1 1 0 0 1-1.2-.8l-.6-4.3A1 1 0 0 1 4 8.5Z" />
          <path d="M18.4 8.4 21 8M18.9 10.8l2.6-.5" />
          <path d="M9.5 14v3.5H6M6 15.5v4" />
          <circle cx="7" cy="10.9" r=".8" />
        </svg>
      );
    case 'access':
      // Face-recognition terminal on a turnstile post
      return (
        <svg {...common}>
          <rect x="7" y="2.5" width="10" height="11" rx="1.6" />
          <circle cx="12" cy="7" r="2" />
          <path d="M9.4 11.3c.7-1 1.6-1.5 2.6-1.5s1.9.5 2.6 1.5" />
          <path d="M12 13.5v5" />
          <path d="M7.5 21.5h9M9 18.5h6" />
        </svg>
      );
    default:
      // Cable reel & wrench — accessories and services
      return (
        <svg {...common}>
          <circle cx="8.5" cy="14.5" r="5" />
          <circle cx="8.5" cy="14.5" r="1.6" />
          <path d="M13.5 14.5h2.5c1.4 0 2.5-1.1 2.5-2.5V9" />
          <path d="m15.7 3.8 2.8 2.8M20.3 3.1a2.6 2.6 0 0 1-3.4 3.4L14.2 9.2" />
        </svg>
      );
  }
}
