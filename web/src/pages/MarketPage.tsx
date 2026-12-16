import { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  ExternalLink,
  Filter,
  Play,
  Search,
  X,
  Settings2,
  Sparkles,
  Users,
} from 'lucide-react';
import { GAME_TEMPLATES, type GameTemplate, type TemplateDemo } from '@teacher-gen/shared';
import { Modal } from '../components/ui/Modal';
import { useAuth } from '../context/AuthContext';
import { apiJson } from '../lib/api';

const SUBJECTS = ['全部', '数学', '语文', '英语', '科学', '通用'] as const;
const PLAY_MODE_LABELS: Record<string, string> = { '全部玩法': '全部玩法', single: '个人挑战', 'dual-pk': '双人 PK', class: '全班互动', demo: '互动演示' };

const SUBJECT_BADGE: Record<string, string> = {
  数学: 'bg-brand-soft text-brand',
  语文: 'bg-redink-soft text-redink',
  英语: 'bg-[#e6edf7] text-[#34558b]',
  科学: 'bg-chalk-soft text-chalk-ink',
  通用: 'bg-paper text-muted',
};

export interface SelectedTemplateLaunch {
  templateId: string;
  templateName: string;
  prompt: string;
  autoStart: boolean;
}

interface MarketPageProps {
  onUseTemplate: (launch: SelectedTemplateLaunch) => void;
  navigate?: (to: string) => void;
}

export function MarketPage({ onUseTemplate, navigate }: MarketPageProps) {
  const { user } = useAuth();
  const userSubject = user?.subject || '';
  const [subject, setSubject] = useState<(typeof SUBJECTS)[number]>(
    (userSubject || '全部') as (typeof SUBJECTS)[number],
  );
  const [query, setQuery] = useState('');
  const [grade, setGrade] = useState('全部年级');
  const [playMode, setPlayMode] = useState('全部玩法');
  const [onlyPlayable, setOnlyPlayable] = useState(false);
  const [demos, setDemos] = useState<Record<string, TemplateDemo>>({});
  const [previewTarget, setPreviewTarget] = useState<{
    template: GameTemplate;
    demo: TemplateDemo;
  } | null>(null);
  const [activeTemplate, setActiveTemplate] = useState<GameTemplate | null>(null);
  const [customPrompt, setCustomPrompt] = useState('');

  // 当老师在右上角切换任教学科时，游戏市场自动联动筛选到该学科
  useEffect(() => {
    setSubject((userSubject || '全部') as (typeof SUBJECTS)[number]);
  }, [userSubject]);

  useEffect(() => {
    let active = true;
    void apiJson<{ demos: Record<string, TemplateDemo> }>('/api/games/template-demos')
      .then((res) => {
        if (active) setDemos(res.demos || {});
      })
      .catch(() => {
        // non-blocking
      });
    return () => {
      active = false;
    };
  }, []);

  const demoCount = useMemo(() => Object.keys(demos).length, [demos]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = GAME_TEMPLATES.filter((t) => {
      if (subject !== '全部' && t.subject !== subject) return false;
      if (grade !== '全部年级' && t.grade !== grade && t.grade !== '全年级') return false;
      if (playMode !== '全部玩法' && t.playMode !== playMode) return false;
      if (onlyPlayable && !demos[t.id]) return false;
      if (!q) return true;
      return (
        t.id.toLowerCase().includes(q) ||
        t.name.toLowerCase().includes(q) ||
        t.tagline.toLowerCase().includes(q) ||
        t.defaultPrompt.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.grade.toLowerCase().includes(q) ||
        t.highlights.some((h) => h.toLowerCase().includes(q))
      );
    });
    // Sort templates with playable demos first while keeping relative order
    return [...list].sort((a, b) => Number(Boolean(demos[b.id])) - Number(Boolean(demos[a.id])));
  }, [subject, query, grade, playMode, onlyPlayable, demos]);

  const gradeOptions = useMemo(
    () => ['全部年级', ...Array.from(new Set(GAME_TEMPLATES.map((t) => t.grade))).sort((a, b) => a.localeCompare(b, 'zh-CN'))],
    [],
  );
  const playModeOptions = useMemo(() => ['全部玩法', 'single', 'dual-pk', 'class', 'demo'], []);
  const hasFilters =
    Boolean(query.trim()) ||
    subject !== '全部' ||
    grade !== '全部年级' ||
    playMode !== '全部玩法' ||
    onlyPlayable;
  const clearFilters = () => {
    setQuery('');
    setSubject('全部');
    setGrade('全部年级');
    setPlayMode('全部玩法');
    setOnlyPlayable(false);
  };

  const openModal = (tpl: GameTemplate) => {
    setActiveTemplate(tpl);
    setCustomPrompt(tpl.defaultPrompt);
  };

  const launch = (autoStart: boolean) => {
    if (!activeTemplate) return;
    const text = customPrompt.trim() || activeTemplate.defaultPrompt;
    onUseTemplate({
      templateId: activeTemplate.id,
      templateName: activeTemplate.name,
      prompt: text,
      autoStart,
    });
    setActiveTemplate(null);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div className="max-w-2xl">
          <div className="mb-1 text-xs font-semibold tracking-wide text-brand">备课灵感 · 一键变成可玩的课堂活动</div>
          <h1 className="font-kai text-3xl text-board">课堂游戏市场</h1>
          <p className="mt-1.5 text-sm text-muted">
            从 {GAME_TEMPLATES.length} 套玩法中挑选，也可以先试玩示范样板，再替换成本节课的知识点
            {userSubject ? ` · 已按任教学科「${userSubject}」筛选` : ''}
          </p>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="relative flex-1 sm:w-64 sm:flex-none">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-faint" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索玩法、知识点或年级..."
              className="input pl-9 pr-9"
            />
            {query && (
              <button
                type="button"
                aria-label="清空搜索"
                onClick={() => setQuery('')}
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-faint hover:bg-paper hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          {user?.role === 'admin' && navigate && (
            <button
              type="button"
              onClick={() => navigate('/admin')}
              className="btn btn-secondary btn-sm shrink-0"
              title="在管理后台为模板绑定示范试玩游戏"
            >
              <Settings2 className="h-3.5 w-3.5" />
              管理示范样板
            </button>
          )}
        </div>
      </div>

      {/* Subject filter pills */}
      <section aria-label="按学科筛选" className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {SUBJECTS.map((s) => {
            const active = subject === s;
            const count =
              s === '全部'
                ? GAME_TEMPLATES.length
                : GAME_TEMPLATES.filter((t) => t.subject === s).length;
            return (
              <button
                key={s}
                type="button"
                onClick={() => setSubject(s)}
                aria-pressed={active}
                className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors ${
                  active
                    ? 'border-brand bg-brand text-white'
                    : 'border-line bg-white text-muted hover:border-line-strong hover:text-ink'
                }`}
              >
                <span>{s}</span>
                <span className={`text-xs ${active ? 'text-white/80' : 'text-faint'}`}>{count}</span>
              </button>
            );
          })}
        </div>

        {demoCount > 0 && (
          <button
            type="button"
            onClick={() => setOnlyPlayable((v) => !v)}
            aria-pressed={onlyPlayable}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              onlyPlayable
                ? 'border-board bg-board text-white'
                : 'border-line bg-white text-board hover:border-board/50'
            }`}
          >
            <Play className="h-3 w-3 fill-current" />
            <span>仅看可试玩样板 ({demoCount})</span>
          </button>
        )}
      </section>

      <div className="mb-5 flex flex-wrap items-center gap-2 border-y border-line py-3">
        <span className="inline-flex items-center gap-1.5 pr-1 text-xs font-semibold text-muted">
          <Filter className="h-3.5 w-3.5" />筛选
        </span>
        <label className="sr-only" htmlFor="market-grade">年级</label>
        <select
          id="market-grade"
          value={grade}
          onChange={(e) => setGrade(e.target.value)}
          className="input h-9 w-auto min-w-32 py-1.5 text-xs"
        >
          {gradeOptions.map((g) => <option key={g}>{g}</option>)}
        </select>
        <label className="sr-only" htmlFor="market-mode">玩法类型</label>
        <select
          id="market-mode"
          value={playMode}
          onChange={(e) => setPlayMode(e.target.value)}
          className="input h-9 w-auto min-w-32 py-1.5 text-xs"
        >
          {playModeOptions.map((m) => <option key={m} value={m}>{PLAY_MODE_LABELS[m] ?? m}</option>)}
        </select>
        <span className="ml-auto text-xs tabular-nums text-muted" aria-live="polite">
          显示 <strong className="text-ink">{filtered.length}</strong> / {GAME_TEMPLATES.length} 套
        </span>
        {hasFilters && (
          <button type="button" onClick={clearFilters} className="rounded px-2 py-1 text-xs font-medium text-brand hover:bg-brand-soft">
            清除筛选
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="panel py-16 text-center text-sm text-muted">
          没有找到匹配的模板，试试调整筛选条件或清除筛选
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((tpl) => {
            const demo = demos[tpl.id];
            return (
              <article
                key={tpl.id}
                className="panel flex flex-col overflow-hidden transition-colors hover:border-line-strong"
              >
                {/* Visual cover banner */}
                <div
                  className={`relative flex items-center justify-between border-b border-line px-5 py-4 ${tpl.accentBg}`}
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/70 bg-white/80 text-2xl">
                      {tpl.emoji}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                            SUBJECT_BADGE[tpl.subject] ?? 'bg-paper text-muted'
                          }`}
                        >
                          {tpl.subject}
                        </span>
                        <span className="text-xs font-medium text-muted">{tpl.grade}适用</span>
                        {demo && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-board px-2 py-0.5 text-[10px] font-semibold text-white">
                            <Play className="h-2.5 w-2.5 fill-current" />
                            可试玩
                          </span>
                        )}
                      </div>
                      <h2 className="mt-1 text-base font-bold leading-snug text-ink">{tpl.name}</h2>
                    </div>
                  </div>
                </div>

                <div className="flex flex-1 flex-col p-4 sm:p-5">
                  <p className="text-[13px] leading-relaxed text-muted">{tpl.tagline}</p>

                  <div className="mt-3.5 flex flex-wrap gap-1.5">
                    {tpl.highlights.map((h) => (
                      <span
                        key={h}
                        className="rounded-full bg-paper px-2.5 py-0.5 text-[11px] font-medium text-muted"
                      >
                        {h}
                      </span>
                    ))}
                  </div>

                  <div className="mt-4 flex items-center gap-4 text-xs text-faint">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" />
                      {tpl.playModeLabel}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {tpl.duration}
                    </span>
                  </div>

                  <div className="mt-5 flex items-center gap-2 border-t border-line pt-4">
                    {demo ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setPreviewTarget({ template: tpl, demo })}
                          className="btn btn-secondary flex-1"
                        >
                          <Play className="h-3.5 w-3.5" />
                          试玩样板
                        </button>
                        <button
                          type="button"
                          onClick={() => openModal(tpl)}
                          className="btn btn-primary flex-1"
                        >
                          <Sparkles className="h-4 w-4" />
                          做同款
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openModal(tpl)}
                        className="btn btn-primary w-full"
                      >
                        <Sparkles className="h-4 w-4" />
                        用这个模板生成
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Playable Demo Preview Modal */}
      {previewTarget && (
        <Modal
          title={`${previewTarget.template.emoji} 示范样板试玩：${previewTarget.template.name}`}
          description={`当前示范作品：《${previewTarget.demo.title}》（课堂码 ${previewTarget.demo.shortCode}）。可直接点击交互体验，满意后点右下角一键做同款。`}
          onClose={() => setPreviewTarget(null)}
          size="2xl"
          footer={
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <a
                href={`/play/${previewTarget.demo.shortCode}`}
                target="_blank"
                rel="noreferrer"
                className="btn btn-secondary btn-sm"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                新窗口全屏试玩
              </a>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewTarget(null)}
                  className="btn btn-secondary"
                >
                  关闭
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const tpl = previewTarget.template;
                    setPreviewTarget(null);
                    openModal(tpl);
                  }}
                  className="btn btn-primary"
                >
                  <Sparkles className="h-4 w-4" />
                  满意，用这个模板做同款
                </button>
              </div>
            </div>
          }
        >
          <div className="bg-board-deep/90 p-3 sm:p-4">
            <div className="overflow-hidden rounded-xl border border-white/15 bg-white shadow-inner">
              <iframe
                key={previewTarget.demo.shortCode}
                src={`/play/${previewTarget.demo.shortCode}`}
                title={previewTarget.demo.title}
                sandbox="allow-scripts"
                className="h-[62vh] min-h-[420px] w-full border-0"
              />
            </div>
          </div>
        </Modal>
      )}

      {activeTemplate && (
        <Modal
          title={`${activeTemplate.emoji} 套用模板：${activeTemplate.name}`}
          description="可直接生成示范题，也可以把下面提示词里的年级、学科或知识点改成你这节课的内容。"
          onClose={() => setActiveTemplate(null)}
          size="md"
        >
          <div className="space-y-4 p-5">
            <div className="rounded-xl border border-line bg-paper p-3.5 text-xs leading-relaxed text-muted">
              <div className="font-semibold text-ink">
                模板特色：{activeTemplate.playModeLabel} · {activeTemplate.duration}
              </div>
              <div className="mt-1">{activeTemplate.tagline}</div>
            </div>

            <div>
              <label className="field-label" htmlFor="tpl-prompt">
                自定义本节课的年级、学科和题目内容
              </label>
              <textarea
                id="tpl-prompt"
                rows={4}
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                className="input resize-y leading-relaxed"
              />
              <p className="mt-1.5 text-xs text-faint">
                小提示：你可以保留玩法不变，只把年级、学科和知识点（或贴入自己的生字/单词/口算题）改掉。
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setActiveTemplate(null)}
                className="btn btn-secondary"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => launch(false)}
                className="btn btn-secondary"
              >
                带入工作台再调整
              </button>
              <button
                type="button"
                onClick={() => launch(true)}
                className="btn btn-primary"
              >
                <Sparkles className="h-4 w-4" />
                立即开始生成
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
