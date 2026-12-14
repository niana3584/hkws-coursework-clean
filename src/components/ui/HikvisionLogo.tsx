import wordmark from '../../assets/hikvision-wordmark.png';

interface HikvisionLogoProps {
  className?: string;
  height?: number;
  tone?: 'dark' | 'light' | 'watermark';
}

export function HikvisionLogo({ className = '', height = 15, tone = 'dark' }: HikvisionLogoProps) {
  return (
    <img
      alt="HIKVISION 海康威视"
      src={wordmark}
      draggable={false}
      className={`w-auto shrink-0 select-none ${tone === 'light' ? '' : 'brightness-125'} ${className}`}
      style={{ height }}
    />
  );
}
