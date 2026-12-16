import { RotateCcw } from 'lucide-react';
import type { GameDetail } from '@teacher-gen/shared';
import { Modal } from './ui/Modal';

interface VersionDrawerProps {
  versions: GameDetail['versions'];
  currentVersionId: number | null;
  rollingBack: boolean;
  onRollback: (versionId: number) => void;
  onClose: () => void;
}

const EDIT_LABELS: Record<string, { text: string; cls: string }> = {
  create: { text: '首次生成', cls: 'bg-brand-soft text-brand' },
  clone: { text: '免费复制', cls: 'bg-brand-soft text-brand' },
  chat_edit: { text: '对话修改', cls: 'bg-[#e6edf7] text-[#34558b]' },
  data_edit: { text: '改题', cls: 'bg-brand-soft text-brand' },
  auto_repair: { text: '自动修复', cls: 'bg-chalk-soft text-chalk-ink' },
  manual_repair: { text: '手动修复', cls: 'bg-chalk-soft text-chalk-ink' },
  rollback: { text: '恢复旧版', cls: 'bg-paper text-muted' },
};

export function VersionDrawer({
  versions,
  currentVersionId,
  rollingBack,
  onRollback,
  onClose,
}: VersionDrawerProps) {
  return (
    <Modal
      title="历史版本"
      description="每次修改都会保存一版。改坏了可以恢复到之前任意一版。"
      onClose={onClose}
      placement="side"
    >
      <ol className="relative px-5 py-4">
        {versions.map((v, idx) => {
          const isCurrent = v.id === currentVersionId;
          const badge = EDIT_LABELS[v.editType] ?? { text: v.editType, cls: 'bg-paper text-muted' };
          const tokens = v.promptTokens + v.completionTokens;
          return (
            <li key={v.id} className="relative flex gap-3 pb-5 last:pb-0">
              {idx < versions.length - 1 && (
                <span className="absolute top-6 bottom-0 left-[15px] w-px bg-line" aria-hidden="true" />
              )}
              <span
                className={`relative z-10 flex h-[31px] w-[31px] shrink-0 items-center justify-center rounded-full border text-xs font-bold tabular-nums ${
                  isCurrent ? 'border-brand bg-brand text-white' : 'border-line-strong bg-white text-muted'
                }`}
              >
                {v.versionNum}
              </span>
              <div
                className={`min-w-0 flex-1 rounded-xl border p-3 ${
                  isCurrent ? 'border-brand/40 bg-brand-soft/40' : 'border-line bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className={`rounded-md px-1.5 py-0.5 text-xs font-semibold ${badge.cls}`}>{badge.text}</span>
                    {isCurrent && <span className="text-xs font-semibold text-brand">正在使用</span>}
                  </div>
                  {!isCurrent && (
                    <button
                      type="button"
                      disabled={rollingBack}
                      onClick={() => onRollback(v.id)}
                      className="btn btn-secondary btn-sm"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      恢复这版
                    </button>
                  )}
                </div>
                <p className="mt-2 line-clamp-3 text-[13px] leading-relaxed text-ink">{v.prompt}</p>
                <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-faint">
                  <span>{v.createdAt}</span>
                  <span>{tokens > 0 ? `${tokens.toLocaleString()} tokens，${Number(v.creditsCost).toFixed(2)} 积分` : '免费'}</span>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </Modal>
  );
}
