import { PLATFORM_COLORS } from '../types';

interface PlatformMarkProps {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function PlatformMark({ name, size = 'md', className = '' }: PlatformMarkProps) {
  const meta = PLATFORM_COLORS[name] ?? {
    bg: 'bg-slate-600',
    text: 'text-slate-700 dark:text-slate-300',
    hex: '#475569',
    short: name.slice(0, 3).toUpperCase(),
  };

  const sizeClasses =
    size === 'sm'
      ? 'w-8 h-8 text-[10px] rounded-lg'
      : size === 'lg'
        ? 'w-12 h-12 text-xs rounded-2xl'
        : 'w-10 h-10 text-[11px] rounded-xl';

  return (
    <span
      className={`${meta.bg} ${sizeClasses} inline-flex items-center justify-center font-bold tracking-tight text-white shrink-0 select-none ${className}`}
      aria-hidden="true"
    >
      {meta.short.slice(0, 4)}
    </span>
  );
}
