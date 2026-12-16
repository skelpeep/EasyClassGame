import { useMemo, useRef, useState } from 'react';
import { ClipboardPaste, Plus, Trash2 } from 'lucide-react';
import { extractGameData } from '@teacher-gen/shared';
import { Modal } from './ui/Modal';

interface DataEditorModalProps {
  htmlCode: string;
  saving: boolean;
  onClose: () => void;
  onSave: (newData: Record<string, unknown>) => Promise<void>;
}

interface EditableItem {
  question?: string;
  options?: string[];
  answer?: string;
  hint?: string;
  category?: string;
  [key: string]: unknown;
}

type EditorMode = 'form' | 'bulk' | 'json';

function parseBulkLines(raw: string, templateItem?: EditableItem): EditableItem[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const parsed: Array<{ question: string; answer: string; explicitOptions?: string[] }> = [];
  for (const line of lines) {
    // Strip leading numbering like "1. " or "1、" or "(1) "
    const cleaned = line.replace(/^(?:\(\d+\)|（\d+）|\d+[.、)）])\s*/, '').trim();
    if (!cleaned) continue;

    let cols: string[] = [];
    if (cleaned.includes('\t')) {
      cols = cleaned.split('\t').map((s) => s.trim());
    } else if (/[|｜]/.test(cleaned)) {
      cols = cleaned.split(/[|｜]/).map((s) => s.trim());
    } else if (/=>|->/.test(cleaned)) {
      cols = cleaned.split(/=>|->/).map((s) => s.trim());
    } else if (cleaned.includes('=')) {
      const idx = cleaned.lastIndexOf('=');
      cols = [cleaned.slice(0, idx).trim(), cleaned.slice(idx + 1).trim()];
    } else if (/[：:]/.test(cleaned)) {
      const idx = cleaned.search(/[：:]/);
      cols = [cleaned.slice(0, idx).trim(), cleaned.slice(idx + 1).trim()];
    } else if (/[,，]/.test(cleaned)) {
      cols = cleaned.split(/[,，]/).map((s) => s.trim());
    }

    const question = cols[0] ?? '';
    const answer = cols[1] ?? '';
    if (!question || !answer) continue;

    let explicitOptions: string[] | undefined;
    if (cols[2]) {
      const opts = cols
        .slice(2)
        .join(',')
        .split(/[,，/；;]/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (opts.length >= 2) {
        if (!opts.includes(answer)) opts.unshift(answer);
        explicitOptions = Array.from(new Set(opts));
      }
    }
    parsed.push({ question, answer, explicitOptions });
  }

  const wantsOptions = Array.isArray(templateItem?.options);
  const allAnswers = Array.from(new Set(parsed.map((p) => p.answer).filter(Boolean)));

  return parsed.map((p, idx) => {
    const item: EditableItem = {
      id: idx + 1,
      question: p.question,
      answer: p.answer,
    };
    if (p.explicitOptions) {
      item.options = p.explicitOptions;
    } else if (wantsOptions) {
      // Auto-build 4 choices using other answers in this batch as distractors
      const distractors = allAnswers.filter((a) => a !== p.answer);
      const picked: string[] = [p.answer];
      for (let i = 0; i < distractors.length && picked.length < 4; i++) {
        const candidate = distractors[(idx + i) % distractors.length];
        if (!picked.includes(candidate)) picked.push(candidate);
      }
      // Deterministic lightweight shuffle per index so answers aren't always option A
      const rotated = picked.map((_, k) => picked[(k + idx) % picked.length]);
      item.options = rotated;
    }
    if (templateItem && typeof templateItem.category === 'string' && !wantsOptions) {
      item.category = p.answer;
    }
    return item;
  });
}

export function DataEditorModal({ htmlCode, saving, onClose, onSave }: DataEditorModalProps) {
  const extracted = extractGameData(htmlCode);
  const initialData = extracted?.data ?? null;
  const hasItemsArray = Boolean(initialData && Array.isArray(initialData.items));

  const [mode, setMode] = useState<EditorMode>(hasItemsArray ? 'form' : 'json');
  const [title, setTitle] = useState(String(initialData?.title ?? ''));
  const [timeLimit, setTimeLimit] = useState<string>(
    initialData?.timeLimit !== undefined ? String(initialData.timeLimit) : '',
  );
  const [items, setItems] = useState<EditableItem[]>(
    Array.isArray(initialData?.items) ? (initialData.items as EditableItem[]) : [],
  );
  const [rawJson, setRawJson] = useState(
    initialData ? JSON.stringify(initialData, null, 2) : '',
  );
  const [bulkText, setBulkText] = useState('');
  const [error, setError] = useState<string | null>(null);
  // 每道题的稳定 key，删除中间的题时输入框状态不会串位
  const keySeq = useRef(0);
  const newKey = () => ++keySeq.current;
  const [rowKeys, setRowKeys] = useState<number[]>(() => items.map(() => newKey()));

  const bulkPreview = useMemo(
    () => parseBulkLines(bulkText, items[0]),
    [bulkText, items],
  );

  if (!initialData) {
    return (
      <Modal
        title="改题"
        onClose={onClose}
        size="sm"
        footer={
          <button type="button" onClick={onClose} className="btn btn-primary">
            知道了
          </button>
        }
      >
        <p className="px-5 py-4 text-sm leading-relaxed text-muted">
          这个游戏没有单独的题目数据（常见于演示、模拟类玩法），不能在这里改题。请在左侧输入框直接说要改什么。
        </p>
      </Modal>
    );
  }

  const updateItem = (idx: number, patch: Partial<EditableItem>) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const addItem = () => {
    const sample = items[0];
    setRowKeys((prev) => [...prev, newKey()]);
    setItems((prev) => [
      ...prev,
      {
        id: prev.length + 1,
        question: '',
        ...(Array.isArray(sample?.options) ? { options: ['', '', '', ''] } : {}),
        answer: '',
      },
    ]);
  };

  const applyBulkImport = (replaceAll: boolean) => {
    if (bulkPreview.length === 0) {
      setError('未能识别到有效题目，请按「题目 | 答案」每行一题的格式粘贴');
      return;
    }
    setError(null);
    if (replaceAll) {
      setItems(bulkPreview);
      setRowKeys(bulkPreview.map(() => newKey()));
    } else {
      const startId = items.length + 1;
      const appended = bulkPreview.map((it, i) => ({ ...it, id: startId + i }));
      setItems((prev) => [...prev, ...appended]);
      setRowKeys((prev) => [...prev, ...appended.map(() => newKey())]);
    }
    setBulkText('');
    setMode('form');
  };

  const handleSave = async () => {
    setError(null);
    try {
      let payload: Record<string, unknown>;
      if (mode === 'json') {
        const parsed = JSON.parse(rawJson);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          setError('顶层必须是 JSON 对象');
          return;
        }
        payload = parsed as Record<string, unknown>;
      } else {
        payload = {
          ...initialData,
          title: title.trim() || initialData.title,
          ...(timeLimit !== '' && Number.isFinite(Number(timeLimit))
            ? { timeLimit: Number(timeLimit) }
            : {}),
          items,
        };
      }
      await onSave(payload);
      onClose();
    } catch (err) {
      setError(
        err instanceof SyntaxError
          ? 'JSON 格式有误，请检查逗号和引号'
          : err instanceof Error
            ? err.message
            : '保存失败，请重试',
      );
    }
  };

  const switchMode = (next: EditorMode) => {
    if (next === mode) return;
    setError(null);
    if (mode === 'json' && next !== 'json') {
      try {
        const parsed = JSON.parse(rawJson) as Record<string, unknown>;
        setTitle(String(parsed.title ?? ''));
        if (parsed.timeLimit !== undefined) setTimeLimit(String(parsed.timeLimit));
        if (Array.isArray(parsed.items)) {
          setItems(parsed.items as EditableItem[]);
          setRowKeys(parsed.items.map(() => newKey()));
        }
      } catch {
        setError('JSON 格式有误，改正后才能切出 JSON 模式');
        return;
      }
    }
    if (next === 'json') {
      setRawJson(
        JSON.stringify(
          {
            ...initialData,
            title: title.trim() || initialData.title,
            ...(timeLimit !== '' ? { timeLimit: Number(timeLimit) } : {}),
            items,
          },
          null,
          2,
        ),
      );
    }
    setMode(next);
  };

  const availableModes: Array<{ id: EditorMode; label: string }> = hasItemsArray
    ? [
        { id: 'form', label: '表单' },
        { id: 'bulk', label: '批量粘贴' },
        { id: 'json', label: 'JSON' },
      ]
    : [{ id: 'json', label: 'JSON' }];

  const modeSwitch = (
    <div className="inline-flex rounded-lg bg-paper p-0.5 text-xs" role="group" aria-label="编辑方式">
      {availableModes.map((m) => (
        <button
          key={m.id}
          type="button"
          aria-pressed={mode === m.id}
          onClick={() => switchMode(m.id)}
          className={`rounded-md px-2.5 py-1 font-medium ${
            mode === m.id ? 'bg-white text-ink shadow-sm' : 'text-muted hover:text-ink'
          }`}
        >
          {m.label}
        </button>
      ))}
    </div>
  );

  return (
    <Modal
      title="改题（0 积分免费）"
      description="改错字、换题目、从 Excel/Word 批量粘贴都可以，不会改动游戏玩法，也不扣积分。"
      onClose={onClose}
      size="xl"
      dismissible={!saving}
      headerExtra={modeSwitch}
      footer={
        mode === 'bulk' ? (
          <>
            <button type="button" onClick={() => setMode('form')} className="btn btn-secondary">
              返回表单
            </button>
            <button
              type="button"
              disabled={bulkPreview.length === 0}
              onClick={() => applyBulkImport(false)}
              className="btn btn-secondary"
            >
              追加 {bulkPreview.length} 题到末尾
            </button>
            <button
              type="button"
              disabled={bulkPreview.length === 0}
              onClick={() => applyBulkImport(true)}
              className="btn btn-primary"
            >
              <ClipboardPaste className="h-4 w-4" />
              替换为这 {bulkPreview.length} 题
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={onClose} disabled={saving} className="btn btn-secondary">
              取消
            </button>
            <button type="button" disabled={saving} onClick={handleSave} className="btn btn-primary">
              {saving ? '正在保存' : '保存并刷新游戏'}
            </button>
          </>
        )
      }
    >
      <div className="p-5">
        {error && (
          <div className="mb-4 rounded-xl border border-redink/20 bg-redink-soft px-4 py-2.5 text-sm text-redink">
            {error}
          </div>
        )}

        {mode === 'json' ? (
          <textarea
            value={rawJson}
            onChange={(e) => setRawJson(e.target.value)}
            rows={20}
            spellCheck={false}
            aria-label="题目数据 JSON"
            className="input bg-paper font-mono text-xs leading-relaxed focus:bg-white"
          />
        ) : mode === 'bulk' ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-line bg-paper p-3.5 text-xs leading-relaxed text-muted">
              <div className="font-semibold text-ink">支持直接从 Excel / Word / 备课文档复制粘贴（每行 1 题）：</div>
              <ul className="mt-1.5 list-disc space-y-1 pl-4">
                <li>
                  两列格式（推荐）：<code className="rounded bg-white px-1">7 × 8 = ? | 56</code> 或{' '}
                  <code className="rounded bg-white px-1">apple = 苹果</code> 或 Excel 复制的两列（自动识别 Tab）
                </li>
                <li>
                  自带选项格式：<code className="rounded bg-white px-1">6 × 9 = ? | 54 | 48,54,56,63</code>
                </li>
                {Array.isArray(items[0]?.options) && (
                  <li className="text-brand">
                    当前游戏为选择题，若只粘贴「题目 | 答案」两列，系统会自动从其他题答案里生成干扰选项！
                  </li>
                )}
              </ul>
            </div>

            <textarea
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              rows={9}
              placeholder={'例如：\napple | 苹果\nbanana | 香蕉\ntiger | 老虎\npanda | 熊猫'}
              className="input font-mono text-sm leading-relaxed"
              autoFocus
            />

            {bulkPreview.length > 0 && (
              <div className="rounded-xl border border-brand/25 bg-brand-soft/40 p-3.5">
                <div className="text-xs font-semibold text-board">
                  已实时识别 {bulkPreview.length} 道有效题目（导入后仍可在表单里逐题微调）：
                </div>
                <ul className="mt-2 space-y-1 text-xs text-ink">
                  {bulkPreview.slice(0, 5).map((it, idx) => (
                    <li key={idx} className="flex items-center justify-between gap-3 border-b border-dashed border-line/70 py-1 last:border-0">
                      <span className="truncate">
                        {idx + 1}. {String(it.question ?? '')}
                      </span>
                      <span className="shrink-0 font-semibold text-brand">
                        {String(it.answer ?? '')}
                        {Array.isArray(it.options) && (
                          <span className="ml-2 font-normal text-faint">
                            （{it.options.length} 选项）
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                  {bulkPreview.length > 5 && (
                    <li className="pt-1 text-center text-faint">... 还有 {bulkPreview.length - 5} 题</li>
                  )}
                </ul>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="field-label" htmlFor="gd-title">游戏标题</label>
                <input id="gd-title" value={title} onChange={(e) => setTitle(e.target.value)} className="input" />
              </div>
              {timeLimit !== '' && (
                <div>
                  <label className="field-label" htmlFor="gd-time">倒计时（秒）</label>
                  <input
                    id="gd-time"
                    type="number"
                    min={1}
                    value={timeLimit}
                    onChange={(e) => setTimeLimit(e.target.value)}
                    className="input tabular-nums"
                  />
                </div>
              )}
            </div>

            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-bold text-ink">题目（{items.length} 题）</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => switchMode('bulk')}
                    className="btn btn-secondary btn-sm"
                  >
                    <ClipboardPaste className="h-3.5 w-3.5" />
                    批量粘贴
                  </button>
                  <button type="button" onClick={addItem} className="btn btn-secondary btn-sm">
                    <Plus className="h-3.5 w-3.5" />
                    加一题
                  </button>
                </div>
              </div>

              <ol className="divide-y divide-line overflow-hidden rounded-xl border border-line">
                {items.map((item, idx) => (
                  <li key={rowKeys[idx] ?? `i-${idx}`} className="flex gap-3 bg-white px-3.5 py-3">
                    <span className="w-6 shrink-0 pt-2 text-right text-sm font-semibold text-faint tabular-nums">
                      {idx + 1}
                    </span>
                    <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-[1fr_200px]">
                      <input
                        value={String(item.question ?? '')}
                        onChange={(e) => updateItem(idx, { question: e.target.value })}
                        placeholder="题目或词语"
                        aria-label={`第 ${idx + 1} 题题目`}
                        className="input"
                      />
                      <input
                        value={String(item.answer ?? '')}
                        onChange={(e) => updateItem(idx, { answer: e.target.value })}
                        placeholder="正确答案或分类"
                        aria-label={`第 ${idx + 1} 题答案`}
                        className="input border-brand/40 font-medium text-brand"
                      />
                      {Array.isArray(item.options) && (
                        <OptionsInput
                          options={item.options}
                          label={`第 ${idx + 1} 题选项`}
                          onChange={(options) => updateItem(idx, { options })}
                        />
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setItems((prev) => prev.filter((_, i) => i !== idx));
                        setRowKeys((prev) => prev.filter((_, i) => i !== idx));
                      }}
                      aria-label={`删除第 ${idx + 1} 题`}
                      title="删除这题"
                      className="h-9 shrink-0 rounded-lg px-2 text-faint hover:bg-redink-soft hover:text-redink"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

/** 选项输入：保留老师正在输入的原文（包括末尾逗号），同时实时解析成数组 */
function OptionsInput({
  options,
  label,
  onChange,
}: {
  options: string[];
  label: string;
  onChange: (options: string[]) => void;
}) {
  const [raw, setRaw] = useState(() => options.join('，'));
  return (
    <input
      value={raw}
      onChange={(e) => {
        setRaw(e.target.value);
        onChange(
          e.target.value
            .split(/[,，]/)
            .map((s) => s.trim())
            .filter(Boolean),
        );
      }}
      placeholder="选项，用逗号隔开"
      aria-label={label}
      className="input text-[13px] sm:col-span-2"
    />
  );
}
