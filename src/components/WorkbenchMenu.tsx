import { useEffect, useRef, type ReactNode } from 'react';

export function WorkbenchMenu({ label, trigger, children, className = '' }: {
  label: string; trigger: ReactNode; children: ReactNode; className?: string;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: Event) => {
      const menu = ref.current;
      if (menu?.open && !menu.contains(event.target as Node)) menu.open = false;
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('focusin', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('focusin', close);
    };
  }, []);
  return (
    <details ref={ref} className={`wb-menu ${className}`} onKeyDown={(event) => {
      if (event.key === 'Escape') {
        event.currentTarget.open = false;
        event.currentTarget.querySelector('summary')?.focus();
      }
    }}>
      <summary aria-label={label} title={label}>{trigger}</summary>
      <div className="wb-pop" onClick={(event) => {
        if ((event.target as HTMLElement).closest('button') && ref.current) ref.current.open = false;
      }}>{children}</div>
    </details>
  );
}
