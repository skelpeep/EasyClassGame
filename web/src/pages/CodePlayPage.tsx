import { useRef, useState } from 'react';
import { Delete, Loader2 } from 'lucide-react';
import { apiJson } from '../lib/api';
import { CodeCells } from '../components/ui/Brand';

interface CodePlayPageProps {
  navigate: (to: string) => void;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

export function CodePlayPage({ navigate }: CodePlayPageProps) {
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const openGame = async (targetCode: string) => {
    const clean = targetCode.trim();
    if (clean.length < 6) {
      setError('课堂码是 6 位数字，请输完整');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const meta = await apiJson<{ playUrl: string }>(`/api/play/${encodeURIComponent(clean)}/meta`);
      window.location.href = meta.playUrl;
    } catch (err) {
      setError(err instanceof Error ? err.message : '没有找到这个课堂码，请核对后重输');
      setLoading(false);
    }
  };

  const appendDigit = (d: string) => {
    setError(null);
    setCode((prev) => (prev.length >= 6 ? prev : prev + d));
  };

  const keyBase =
    'flex h-16 items-center justify-center rounded-2xl border border-line transition-colors active:scale-[0.97] active:bg-brand-soft sm:h-[72px]';
  const keyCls = `${keyBase} bg-white text-[28px] font-semibold text-ink tabular-nums`;
  const keyFnCls = `${keyBase} bg-paper text-base font-semibold text-muted`;

  return (
    <div className="flex min-h-[calc(100dvh-3.5rem)] items-center justify-center p-4">
      <div className="w-full max-w-[440px] py-6">
        <div className="text-center">
          <h1 className="font-kai text-[34px] leading-tight text-board">输入课堂码</h1>
          <p className="mt-2 text-sm text-muted">老师在工作台“课堂码”里能看到这 6 位数字，不用登录</p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void openGame(code);
          }}
          className="mt-8"
        >
          {/* 键盘输入：透明输入框盖在田字格上 */}
          <div className="relative" onClick={() => inputRef.current?.focus()}>
            <CodeCells code={code} size="lg" showCaret={!loading && code.length < 6} />
            <input
              ref={inputRef}
              value={code}
              // 触屏白板上不自动弹出系统键盘，用下方数字键
              autoFocus={!window.matchMedia('(pointer: coarse)').matches}
              inputMode="numeric"
              autoComplete="off"
              aria-label="6 位课堂码"
              onChange={(e) => {
                setError(null);
                setCode(e.target.value.replace(/[^0-9a-zA-Z]/g, '').slice(0, 6));
              }}
              maxLength={6}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </div>

          <div className="mt-3 min-h-[1.5rem] text-center text-sm font-medium text-redink" role="alert">
            {error}
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2.5">
            {KEYS.map((d) => (
              <button key={d} type="button" onClick={() => appendDigit(d)} className={keyCls}>
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setCode('');
                setError(null);
              }}
              className={keyFnCls}
            >
              清空
            </button>
            <button type="button" onClick={() => appendDigit('0')} className={keyCls}>
              0
            </button>
            <button
              type="button"
              onClick={() => setCode((prev) => prev.slice(0, -1))}
              aria-label="删除一位"
              className={keyFnCls}
            >
              <Delete className="h-7 w-7" />
            </button>
          </div>

          <button
            type="submit"
            disabled={loading || code.length < 6}
            className="btn btn-primary mt-4 h-16 w-full rounded-2xl text-lg"
          >
            {loading ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                正在打开
              </>
            ) : (
              '开始上课'
            )}
          </button>
        </form>

        <div className="mt-6 text-center">
          <button type="button" onClick={() => navigate('/')} className="text-sm text-muted hover:text-brand">
            我是老师，去工作台
          </button>
        </div>
      </div>
    </div>
  );
}
