import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Loader2, RotateCw, Wrench } from 'lucide-react';
import { injectWhiteboardSDK } from '@teacher-gen/shared';

interface SandboxPreviewProps {
  htmlCode: string;
  title: string;
  versionId: number | null;
  shortCode: string | null;
  repairing: boolean;
  /** 首次生成中，黑板上显示的进度文字 */
  generatingText?: string | null;
  /** 粉笔槽右侧的操作按钮 */
  trayActions?: ReactNode;
  onAutoRepair: (errorInfo: string) => void;
  onManualRepair: (errorInfo: string) => void;
}

type Aspect = 'fill' | '16:9' | '4:3';
const ASPECTS: Array<{ id: Aspect; label: string }> = [
  { id: 'fill', label: '铺满' },
  { id: '16:9', label: '16:9' },
  { id: '4:3', label: '4:3' },
];

export function SandboxPreview({
  htmlCode,
  title,
  versionId,
  shortCode,
  repairing,
  generatingText,
  trayActions,
  onAutoRepair,
  onManualRepair,
}: SandboxPreviewProps) {
  const [aspect, setAspect] = useState<Aspect>('fill');
  const [reloadKey, setReloadKey] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [lastError, setLastError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const autoRepairedVersionRef = useRef<Set<number>>(new Set());

  const srcDoc = useMemo(() => {
    if (!htmlCode) return '';
    return injectWhiteboardSDK(htmlCode, { mode: 'preview', title });
  }, [htmlCode, title]);

  useEffect(() => {
    setStatus('loading');
    setLastError(null);
  }, [htmlCode, reloadKey]);

  useEffect(() => {
    const handleMessage = (ev: MessageEvent) => {
      const data = ev.data;
      if (!data || data.source !== 'WB_SDK') return;

      if (data.type === 'WB_READY') {
        setStatus('ready');
        setLastError(null);
      } else if (data.type === 'WB_RUNTIME_ERROR' || data.type === 'WB_BLANK_SCREEN') {
        const errMsg = [data.message, data.stack].filter(Boolean).join('\n');
        setStatus('error');
        setLastError(data.message || '运行时异常');

        if (versionId && !autoRepairedVersionRef.current.has(versionId) && !repairing) {
          autoRepairedVersionRef.current.add(versionId);
          onAutoRepair(errMsg);
        }
      } else if (data.type === 'WB_REQUEST_RELOAD') {
        setReloadKey((k) => k + 1);
      } else if (data.type === 'WB_REQUEST_FULLSCREEN') {
        if (shortCode) {
          window.open(`/play/${shortCode}`, '_blank');
        } else if (containerRef.current?.requestFullscreen) {
          void containerRef.current.requestFullscreen().catch(() => {});
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [versionId, repairing, shortCode, onAutoRepair]);

  if (!htmlCode) {
    return (
      <div className="board-surface on-board relative flex h-full min-h-[360px] flex-col items-center justify-center overflow-hidden rounded-2xl p-8 text-center">
        {generatingText ? (
          <>
            <Loader2 className="h-8 w-8 animate-spin text-chalk" />
            <p className="mt-4 font-kai text-2xl text-white/90">正在准备黑板</p>
            <p className="mt-2 max-w-sm text-sm text-board-text/80">{generatingText}</p>
          </>
        ) : (
          <>
            <p className="font-kai text-[clamp(1.6rem,3vw,2.4rem)] leading-tight text-white/90">
              小游戏会出现在这块黑板上
            </p>
            <ChalkUnderline />
            <ol className="mt-8 grid max-w-xl gap-x-8 gap-y-3 text-left text-sm text-board-text sm:grid-cols-3">
              {[
                ['说清楚', '在左边写上年级、学科和想怎么玩'],
                ['试一试', '在黑板上直接点着玩，哪里不满意就接着说'],
                ['去上课', '用课堂码或离线文件在教室白板打开'],
              ].map(([head, body], i) => (
                <li key={head} className="flex gap-3 sm:block">
                  <span className="font-kai text-2xl leading-none text-chalk">{i + 1}</span>
                  <div className="sm:mt-2">
                    <div className="font-semibold text-white">{head}</div>
                    <div className="mt-0.5 leading-relaxed text-board-text/75">{body}</div>
                  </div>
                </li>
              ))}
            </ol>
          </>
        )}
        <ChalkTray />
      </div>
    );
  }

  const frameStyle =
    aspect === 'fill'
      ? { width: '100%', height: '100%' }
      : aspect === '16:9'
        ? { aspectRatio: '16 / 9', width: 'min(100cqw, calc(100cqh * 16 / 9))' }
        : { aspectRatio: '4 / 3', width: 'min(100cqw, calc(100cqh * 4 / 3))' };

  return (
    <div
      ref={containerRef}
      className="board-surface on-board flex h-full min-h-[420px] flex-col overflow-hidden rounded-2xl p-2.5 sm:p-3"
    >
      <div
        className="relative flex min-h-0 flex-1 items-center justify-center"
        style={{ containerType: 'size' }}
      >
        <div className="relative overflow-hidden rounded-lg bg-white shadow-[0_8px_30px_-12px_rgb(0_0_0/0.6)]" style={frameStyle}>
          <iframe
            key={`${versionId ?? 'v'}-${reloadKey}`}
            title={title || '课堂小游戏预览'}
            srcDoc={srcDoc}
            sandbox="allow-scripts"
            className="h-full w-full border-0"
          />
          {repairing && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-board-deep/70 text-white backdrop-blur-[2px]">
              <Loader2 className="h-7 w-7 animate-spin text-chalk" />
              <span className="font-kai text-xl">正在修复，稍等一下</span>
            </div>
          )}
        </div>
      </div>

      {/* 粉笔槽：状态与操作 */}
      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-board-line pt-2.5 text-[13px]">
        <StatusDot status={repairing ? 'repairing' : status} error={lastError} />

        <div className="flex items-center gap-1">
          <div className="inline-flex rounded-lg bg-board-deep p-0.5" role="group" aria-label="预览比例">
            {ASPECTS.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => setAspect(a.id)}
                aria-pressed={aspect === a.id}
                className={`rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                  aspect === a.id ? 'bg-white/15 text-white' : 'text-board-text/70 hover:text-white'
                }`}
              >
                {a.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            title="从头再玩一次"
            className="btn btn-board btn-sm"
          >
            <RotateCw className="h-3.5 w-3.5" />
            重玩
          </button>
          <button
            type="button"
            disabled={repairing}
            onClick={() =>
              onManualRepair(lastError || '画面排版异常或按钮无法正常点击交互，请全面检查并修复')
            }
            title="画面或点击有问题时，让 AI 免费修复"
            className="btn btn-board btn-sm"
          >
            <Wrench className="h-3.5 w-3.5" />
            修复
          </button>
        </div>

        {trayActions && <div className="ml-auto flex flex-wrap items-center gap-1">{trayActions}</div>}
      </div>
    </div>
  );
}

function StatusDot({
  status,
  error,
}: {
  status: 'loading' | 'ready' | 'error' | 'repairing';
  error: string | null;
}) {
  const map = {
    loading: { dot: 'bg-board-text/50', text: '正在加载' },
    ready: { dot: 'bg-[#7fd3a6]', text: '运行正常' },
    error: { dot: 'bg-[#f5a593]', text: `出错了：${error?.slice(0, 30) ?? '运行异常'}` },
    repairing: { dot: 'bg-chalk animate-pulse', text: '正在免费修复' },
  }[status];
  return (
    <span className="inline-flex min-w-0 items-center gap-2 text-board-text" title={error ?? undefined}>
      <span className={`h-2 w-2 shrink-0 rounded-full ${map.dot}`} />
      <span className="truncate">{map.text}</span>
    </span>
  );
}

function ChalkUnderline() {
  return (
    <svg viewBox="0 0 220 14" className="mt-2 h-3.5 w-56 text-chalk/80" aria-hidden="true">
      <path
        d="M3 9c22-4 44-6 70-5s47 4 72 3 45-4 72-3"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** 黑板下沿的粉笔槽，纯装饰 */
function ChalkTray() {
  return (
    <div className="absolute inset-x-6 bottom-0 flex h-3 items-start gap-6 border-t border-board-line px-6" aria-hidden="true">
      <span className="mt-[-5px] h-[5px] w-8 rounded-full bg-white/70" />
      <span className="mt-[-5px] h-[5px] w-5 rounded-full bg-chalk/80" />
    </div>
  );
}
