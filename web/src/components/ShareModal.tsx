import { useState } from 'react';
import { Check, Copy, Download, Maximize2 } from 'lucide-react';
import { CodeCells } from './ui/Brand';
import { Modal } from './ui/Modal';
import { useToast } from './ui/Toast';

interface ShareModalProps {
  gameId: string;
  title: string;
  shortCode: string;
  onClose: () => void;
}

export function ShareModal({ gameId, title, shortCode, onClose }: ShareModalProps) {
  const toast = useToast();
  const [copied, setCopied] = useState<'code' | 'url' | null>(null);
  const playUrl = `${window.location.origin}/play/${shortCode}`;
  const codeUrl = `${window.location.host}/code`;

  const copyText = async (text: string, type: 'code' | 'url') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(type);
      toast(type === 'code' ? '课堂码已复制' : '链接已复制');
      setTimeout(() => setCopied(null), 1800);
    } catch {
      toast('浏览器不允许复制，请手动选中复制', 'error');
    }
  };

  return (
    <Modal title="在教室白板上打开" description={`《${title}》`} onClose={onClose}>
      <div className="px-5 py-5">
        <div className="rounded-2xl bg-paper px-4 py-5 text-center">
          <CodeCells code={shortCode} size="lg" />
          <p className="mt-4 text-sm leading-relaxed text-muted">
            在白板浏览器打开 <span className="font-semibold text-ink">{codeUrl}</span>，输入课堂码，不用登录
          </p>
          <button
            type="button"
            onClick={() => copyText(shortCode, 'code')}
            className="btn btn-secondary btn-sm mt-3"
          >
            {copied === 'code' ? <Check className="h-3.5 w-3.5 text-brand" /> : <Copy className="h-3.5 w-3.5" />}
            复制课堂码
          </button>
        </div>

        <label className="field-label mt-5" htmlFor="share-url">
          或者直接打开链接
        </label>
        <div className="flex gap-2">
          <input
            id="share-url"
            readOnly
            value={playUrl}
            onFocus={(e) => e.currentTarget.select()}
            className="input bg-paper text-[13px]"
          />
          <button type="button" onClick={() => copyText(playUrl, 'url')} className="btn btn-secondary shrink-0">
            {copied === 'url' ? <Check className="h-4 w-4 text-brand" /> : <Copy className="h-4 w-4" />}
            复制
          </button>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <a href={`/play/${shortCode}`} target="_blank" rel="noreferrer" className="btn btn-primary btn-lg">
            <Maximize2 className="h-4 w-4" />
            全屏上课
          </a>
          <a href={`/api/games/${gameId}/export`} className="btn btn-secondary btn-lg">
            <Download className="h-4 w-4" />
            导出离线文件
          </a>
        </div>
        <p className="mt-2.5 text-center text-xs text-faint">教室没网时，用 U 盘拷贝离线文件，双击就能打开</p>
      </div>
    </Modal>
  );
}
