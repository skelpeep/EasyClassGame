interface CodeCellsProps {
  code: string;
  length?: number;
  size?: 'md' | 'lg';
  /** 下一位待输入的格子高亮 */
  showCaret?: boolean;
}

/** 田字格样式的课堂码 */
export function CodeCells({ code, length = 6, size = 'md', showCaret = false }: CodeCellsProps) {
  const chars = code.split('');
  const cell =
    size === 'lg'
      ? 'w-[clamp(2.75rem,12vw,4.25rem)] text-[clamp(1.75rem,7vw,2.75rem)]'
      : 'w-11 text-2xl';
  return (
    <div className="flex justify-center gap-1.5 sm:gap-2" aria-label={`课堂码 ${code || '未输入'}`}>
      {Array.from({ length }).map((_, i) => {
        const isCaret = showCaret && i === chars.length;
        return (
          <span
            key={i}
            className={`tzg rounded-md ${cell} ${isCaret ? 'ring-2 ring-brand ring-offset-2' : ''}`}
            aria-hidden="true"
          >
            <span>{chars[i] ?? ''}</span>
          </span>
        );
      })}
    </div>
  );
}

/** 品牌标识：一块小黑板，上面一颗粉笔星 */
export function BrandMark({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect x="1" y="3" width="30" height="24" rx="5" fill="var(--color-board)" />
      <rect x="6" y="27" width="20" height="2.5" rx="1.25" fill="var(--color-line-strong)" />
      <path
        d="M16 8.2l2.1 4.3 4.7.7-3.4 3.3.8 4.7-4.2-2.2-4.2 2.2.8-4.7-3.4-3.3 4.7-.7z"
        fill="var(--color-chalk)"
      />
    </svg>
  );
}
