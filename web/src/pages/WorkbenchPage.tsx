import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Brain,
  CheckCircle2,
  Download,
  History,
  ImagePlus,
  LayoutGrid,
  Loader2,
  Maximize2,
  PencilLine,
  Plus,
  RefreshCw,
  RotateCcw,
  SendHorizontal,
  Square,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  GAME_TEMPLATES,
  getTemplatesBySubject,
  type GameDetail,
  type GamePlan,
  type GenerationMode,
} from '@teacher-gen/shared';
import { useAuth } from '../context/AuthContext';
import {
  ApiError,
  apiJson,
  cancelGenerationJobApi,
  getActiveJobApi,
  startGenerationJobApi,
  subscribeJobStream,
  type ChatHistoryTurn,
} from '../lib/api';
import { compressImageFile } from '../lib/image';
import { DataEditorModal } from '../components/DataEditorModal';
import { SandboxPreview } from '../components/SandboxPreview';
import { ShareModal } from '../components/ShareModal';
import { VersionDrawer } from '../components/VersionDrawer';
import { useToast } from '../components/ui/Toast';
import type { SelectedTemplateLaunch } from './MarketPage';

type NoticeTone = 'success' | 'error' | 'repair' | 'data' | 'rollback' | 'info';

interface ChatItem {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  tone?: NoticeTone;
  meta?: string;
  plan?: GamePlan;
  mathFixedCount?: number;
  images?: string[];
}

/** 常用修改：点一下填进输入框，老师确认后再发送 */
const QUICK_TWEAKS = [
  { label: '字再大一点', prompt: '字号和按钮再放大一点，方便后排学生看清' },
  { label: '答对更热闹', prompt: '答对时增加更热闹的星星和鼓励效果' },
  { label: '节奏放慢', prompt: '把节奏调慢一点，给低年级更多思考时间' },
  { label: '改成双人PK', prompt: '改成左右分屏双人同屏PK抢答玩法' },
];

const SUBJECT_TAG: Record<string, string> = {
  数学: 'bg-brand-soft text-brand',
  语文: 'bg-redink-soft text-redink',
  英语: 'bg-[#e6edf7] text-[#34558b]',
  科学: 'bg-chalk-soft text-chalk-ink',
};

const usageText = (
  promptTokens: number,
  completionTokens: number,
  cost: number,
  cachedTokens = 0,
  reasoningTokens = 0,
  cacheWriteTokens = 0,
) => {
  const uncached = Math.max(0, promptTokens - cachedTokens - cacheWriteTokens);
  const outPart =
    reasoningTokens > 0
      ? `输出 ${completionTokens.toLocaleString()}（含思考 ${reasoningTokens.toLocaleString()}）`
      : `输出 ${completionTokens.toLocaleString()}`;
  return `未命中输入 ${uncached.toLocaleString()} / 缓存命中 ${cachedTokens.toLocaleString()}${
    cacheWriteTokens > 0 ? ` / 缓存写 ${cacheWriteTokens.toLocaleString()}` : ''
  } · ${outPart} · 扣 ${Number(cost).toFixed(2)} 积分`;
};

interface WorkbenchPageProps {
  initialGameId: string | null;
  templateLaunch?: SelectedTemplateLaunch | null;
  onConsumeTemplateLaunch?: () => void;
  navigate: (to: string) => void;
}

export function WorkbenchPage({
  initialGameId,
  templateLaunch,
  onConsumeTemplateLaunch,
  navigate,
}: WorkbenchPageProps) {
  const { user, updateCredits } = useAuth();
  const toast = useToast();

  const [gameId, setGameId] = useState<string | null>(initialGameId);
  const [title, setTitle] = useState('');
  const [shortCode, setShortCode] = useState<string | null>(null);
  const [htmlCode, setHtmlCode] = useState('');
  const [currentVersionId, setCurrentVersionId] = useState<number | null>(null);
  const [versions, setVersions] = useState<GameDetail['versions']>([]);
  const [activeTemplate, setActiveTemplate] = useState<{ id: string; name: string } | null>(null);
  const [templatePage, setTemplatePage] = useState(0);

  const teacherSubject = user?.subject || '';
  const matchedTemplates = teacherSubject
    ? getTemplatesBySubject(teacherSubject)
    : GAME_TEMPLATES;
  const pageSize = 4;
  const totalPages = Math.max(1, Math.ceil(matchedTemplates.length / pageSize));
  const safePage = templatePage % totalPages;
  const visibleTemplates = matchedTemplates.slice(
    safePage * pageSize,
    safePage * pageSize + pageSize,
  );

  useEffect(() => {
    setTemplatePage(0);
  }, [teacherSubject]);

  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [input, setInput] = useState('');
  const [attachedImages, setAttachedImages] = useState<string[]>([]);
  const [reviewFirst, setReviewFirst] = useState(false);
  const [generationMode, setGenerationMode] = useState<GenerationMode>(() => {
    try {
      return localStorage.getItem('tg_gen_mode') === 'fast' ? 'fast' : 'deep';
    } catch {
      return 'deep';
    }
  });
  const [pendingPlan, setPendingPlan] = useState<{ prompt: string; plan: GamePlan } | null>(null);

  const [generating, setGenerating] = useState(false);
  const [cancellingJob, setCancellingJob] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [repairing, setRepairing] = useState(false);
  const [savingData, setSavingData] = useState(false);
  const [rollingBack, setRollingBack] = useState(false);

  const [showDataModal, setShowDataModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showVersions, setShowVersions] = useState(false);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const activeJobIdRef = useRef<string | null>(null);

  const addImageFiles = async (files: FileList | File[]) => {
    const arr = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (arr.length === 0) return;
    const remaining = Math.max(0, 3 - attachedImages.length);
    if (remaining === 0) {
      toast('单次最多附带 3 张教材/习题图片', 'error');
      return;
    }
    const picked = arr.slice(0, remaining);
    try {
      const compressed = await Promise.all(picked.map((f) => compressImageFile(f)));
      setAttachedImages((prev) => [...prev, ...compressed].slice(0, 3));
      toast(`已添加 ${compressed.length} 张图片，AI 将自动识别图中题目`);
    } catch (err) {
      toast(err instanceof Error ? err.message : '图片处理失败', 'error');
    }
  };

  const updateGenMode = (mode: GenerationMode) => {
    setGenerationMode(mode);
    try {
      localStorage.setItem('tg_gen_mode', mode);
    } catch {
      // ignore storage errors
    }
  };

  const scrollToBottom = () => {
    setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 50);
  };

  const pushMessage = (item: Omit<ChatItem, 'id'>) => {
    setMessages((prev) => [...prev, { id: `${item.role}-${Date.now()}-${prev.length}`, ...item }]);
    scrollToBottom();
  };

  const fillInput = (text: string) => {
    setInput(text);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(text.length, text.length);
    });
  };

  // 输入框随内容自动增高
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [input]);

  const loadGame = useCallback(async (id: string) => {
    try {
      const res = await apiJson<{ game: GameDetail }>(`/api/games/${id}`);
      const g = res.game;
      setGameId(g.id);
      setTitle(g.title);
      setShortCode(g.shortCode);
      setCurrentVersionId(g.currentVersionId);
      setHtmlCode(g.currentVersion?.htmlCode ?? '');
      setVersions(g.versions);

      let restoredMsgs: ChatItem[];
      if (Array.isArray(g.messages) && g.messages.length > 0) {
        restoredMsgs = g.messages.map((m) => ({
          id: `m-${m.id}`,
          role: m.role,
          tone: m.tone ?? undefined,
          text: m.text,
          meta: m.meta ?? undefined,
          plan: m.plan ?? undefined,
          mathFixedCount: m.mathFixedCount ?? 0,
        }));
      } else {
        restoredMsgs = [...g.versions].reverse().map((v) => {
          const tokens = v.promptTokens + v.completionTokens;
          const isUser = v.editType === 'create' || v.editType === 'chat_edit';
          return {
            id: `v-${v.id}`,
            role: isUser ? 'user' : 'system',
            tone: v.editType === 'data_edit' ? 'data' : v.editType === 'rollback' ? 'rollback' : 'repair',
            text: v.prompt,
            meta:
              tokens > 0
                ? `v${v.versionNum} · ${usageText(
                    v.promptTokens,
                    v.completionTokens,
                    v.creditsCost,
                    v.cachedTokens ?? 0,
                    v.reasoningTokens ?? 0,
                    v.cacheWriteTokens ?? 0,
                  )}`
                : `v${v.versionNum}，免费`,
          };
        });
      }
      setMessages(restoredMsgs);

      // 若是尚未生成 HTML 的草稿会话且已有题库方案，自动恢复续做卡片
      if (!g.currentVersion?.htmlCode && g.latestPlan) {
        const lastUserMsg = [...restoredMsgs].reverse().find((m) => m.role === 'user')?.text || g.title;
        setPendingPlan({ prompt: lastUserMsg, plan: g.latestPlan });
      } else {
        setPendingPlan(null);
      }

      scrollToBottom();
    } catch (err) {
      setMessages([
        {
          id: `err-${Date.now()}`,
          role: 'system',
          tone: 'error',
          text: err instanceof Error ? err.message : '游戏没有加载出来，请刷新页面重试',
        },
      ]);
    }
  }, []);

  useEffect(() => {
    if (initialGameId) {
      void loadGame(initialGameId);
    } else {
      setGameId(null);
      setTitle('');
      setShortCode(null);
      setHtmlCode('');
      setCurrentVersionId(null);
      setVersions([]);
      setMessages([]);
      setPendingPlan(null);
      if (!templateLaunch) {
        setActiveTemplate(null);
      }
    }
  }, [initialGameId, loadGame]);

  // 承接从「游戏市场」带入的模板
  const pendingAutoStartRef = useRef<SelectedTemplateLaunch | null>(null);
  useEffect(() => {
    if (!templateLaunch) return;
    setGameId(null);
    setTitle('');
    setShortCode(null);
    setHtmlCode('');
    setCurrentVersionId(null);
    setVersions([]);
    setMessages([]);
    setPendingPlan(null);
    setActiveTemplate({ id: templateLaunch.templateId, name: templateLaunch.templateName });
    if (templateLaunch.autoStart) {
      pendingAutoStartRef.current = templateLaunch;
    } else {
      fillInput(templateLaunch.prompt);
    }
    onConsumeTemplateLaunch?.();
  }, [templateLaunch, onConsumeTemplateLaunch]);

  const refreshVersions = async (id: string) => {
    try {
      const res = await apiJson<{ game: GameDetail }>(`/api/games/${id}`);
      setVersions(res.game.versions);
    } catch {
      // 版本列表刷新失败不影响当前游戏
    }
  };

  // 卸载页面时仅断开浏览器 SSE 监听，服务端后台任务继续执行
  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
    };
  }, []);

  const attachToJob = useCallback(
    async (
      jobId: string,
      opts: {
        promptForDraft?: string;
        initialPlan?: GamePlan | null;
        hasGameHtml?: boolean;
        reconnected?: boolean;
      } = {},
    ) => {
      if (activeJobIdRef.current === jobId) return;
      streamAbortRef.current?.abort();
      const ctrl = new AbortController();
      streamAbortRef.current = ctrl;
      activeJobIdRef.current = jobId;

      setGenerating(true);
      setStatusText(opts.reconnected ? '已重连后台生成任务，正在同步进度...' : '正在连接 AI');

      let capturedPlan: GamePlan | null = opts.initialPlan ?? null;
      let finished = false;
      const fallbackPrompt = opts.promptForDraft ?? '';
      const alreadyHasHtml = Boolean(opts.hasGameHtml);

      try {
        await subscribeJobStream(
          jobId,
          {
            onStatus: (s) => setStatusText(s.message),
            onSession: (s) => {
              setGameId(s.gameId);
              setShortCode(s.shortCode);
              setTitle(s.title);
              window.history.replaceState(null, '', `/game/${s.gameId}`);
            },
            onPlan: ({ plan, mathFixedCount }) => {
              capturedPlan = plan;
              setMessages((prev) => {
                // 重连场景防重复插入同一个题库卡片
                const exists = prev.some(
                  (m) =>
                    m.role === 'assistant' &&
                    m.plan &&
                    m.plan.title === plan.title &&
                    m.plan.items.length === plan.items.length,
                );
                if (exists) return prev;
                return [
                  ...prev,
                  {
                    id: `assistant-${Date.now()}-${prev.length}`,
                    role: 'assistant',
                    text: `玩法定好了：《${plan.title}》。${plan.summary}`,
                    plan,
                    mathFixedCount,
                  },
                ];
              });
              scrollToBottom();
            },
            onProgress: ({ chars }) => {
              setStatusText(`正在编写游戏，已写 ${chars.toLocaleString()} 字`);
            },
            onDone: (done) => {
              finished = true;
              setPendingPlan(null);
              setGameId(done.gameId);
              setTitle(done.title);
              setShortCode(done.shortCode);
              setCurrentVersionId(done.versionId);
              setHtmlCode(done.htmlCode);
              updateCredits(done.balanceAfter);
              window.history.replaceState(null, '', `/game/${done.gameId}`);
              const fixHint = done.staticFixed ? '（已通过服务端语法预检自动修正）' : '';
              pushMessage({
                role: 'assistant',
                tone: 'success',
                text: `《${done.title}》做好了${fixHint}，右边黑板上可以直接试玩。想改玩法就接着说；只改题目点“改题”，不扣积分。`,
                meta: `v${done.versionNum} · ${usageText(
                  done.promptTokens,
                  done.completionTokens,
                  done.creditsCost,
                  done.cachedTokens ?? 0,
                  done.reasoningTokens ?? 0,
                  done.cacheWriteTokens ?? 0,
                )} · 余额 ${Number(done.balanceAfter).toFixed(2)}`,
              });
              void refreshVersions(done.gameId);
            },
            onError: (msg) => {
              if (!alreadyHasHtml && capturedPlan) {
                setPendingPlan({ prompt: fallbackPrompt || capturedPlan.title, plan: capturedPlan });
              }
              pushMessage({ role: 'system', tone: 'error', text: msg });
            },
          },
          ctrl.signal,
        );
        if (!finished && !ctrl.signal.aborted && !alreadyHasHtml && capturedPlan) {
          setPendingPlan({ prompt: fallbackPrompt || capturedPlan.title, plan: capturedPlan });
        }
      } catch (err) {
        if (ctrl.signal.aborted) return;
        if (!alreadyHasHtml && capturedPlan) {
          setPendingPlan({ prompt: fallbackPrompt || capturedPlan.title, plan: capturedPlan });
        }
        pushMessage({
          role: 'system',
          tone: 'error',
          text: err instanceof Error ? err.message : '与后台任务断开连接，刷新页面可重新查看进度',
        });
      } finally {
        if (activeJobIdRef.current === jobId) {
          activeJobIdRef.current = null;
        }
        if (!ctrl.signal.aborted) {
          setGenerating(false);
          setStatusText('');
        }
      }
    },
    [updateCredits],
  );

  // 页面加载/刷新/从市场返回时，自动重连正在后台跑的生成任务
  useEffect(() => {
    let cancelled = false;
    const checkActiveJob = async () => {
      try {
        const { job } = await getActiveJobApi();
        if (cancelled || !job || job.status !== 'running') return;
        if (job.gameId && job.gameId !== initialGameId) {
          await loadGame(job.gameId);
          window.history.replaceState(null, '', `/game/${job.gameId}`);
        }
        if (!cancelled) {
          toast('检测到后台有进行中的生成任务，已自动续连进度');
          void attachToJob(job.jobId, {
            initialPlan: job.plan,
            promptForDraft: job.title,
            reconnected: true,
          });
        }
      } catch {
        // ignore check errors
      }
    };
    void checkActiveJob();
    return () => {
      cancelled = true;
    };
  }, [initialGameId, loadGame, attachToJob, toast]);

  const isContinuationPrompt = (text: string) =>
    /^(继续|接着做|继续做|继续生成|重试|再试一次|再试试|开始制作|开始吧|好|好的|可以|没问题|ok|go|continue|retry)[！!。.~～]*$/i.test(
      text.trim(),
    );

  const buildChatHistory = (items: ChatItem[]): ChatHistoryTurn[] =>
    items
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .slice(-8)
      .map((m) => {
        if (m.role === 'assistant' && m.plan) {
          const sample = m.plan.items
            .slice(0, 6)
            .map((it) => `${it.question}=>${it.answer}`)
            .join('；');
          return {
            role: 'assistant' as const,
            content: `${m.text}（${m.plan.grade}${m.plan.subject}，共${m.plan.items.length}题：${sample}）`,
          };
        }
        return { role: m.role as 'user' | 'assistant', content: m.text };
      });

  const runGenerate = async (
    promptText: string,
    approvedPlan?: GamePlan | null,
    overrideTemplateId?: string | null,
    imagesToSend: string[] = [],
  ) => {
    const trimmed =
      promptText.trim() ||
      (imagesToSend.length > 0
        ? '请仔细识别图片中的教材知识点或练习题，抽取题目并做成适合小学电子白板互动的课堂小游戏。'
        : '');
    if (!trimmed || generating) return;

    const hasGameHtml = Boolean(htmlCode);
    const effectiveTemplateId = overrideTemplateId ?? activeTemplate?.id ?? null;

    // 如果尚未做出成品 HTML 且已有保留的题库方案，用户输入“继续/重试”时直接接续原题库制作
    let effectivePrompt = trimmed;
    let effectiveApprovedPlan = approvedPlan ?? null;
    const savedDraft = pendingPlan;

    if (
      !hasGameHtml &&
      !effectiveApprovedPlan &&
      savedDraft &&
      imagesToSend.length === 0 &&
      isContinuationPrompt(trimmed)
    ) {
      effectivePrompt = savedDraft.prompt;
      effectiveApprovedPlan = savedDraft.plan;
    }

    const historyPayload = buildChatHistory(messages);

    setGenerating(true);
    setStatusText(imagesToSend.length > 0 ? '正在上传图片并识别题目...' : '正在连接 AI');
    setPendingPlan(null);

    if (!approvedPlan) {
      pushMessage({
        role: 'user',
        text: trimmed,
        images: imagesToSend.length > 0 ? imagesToSend : undefined,
      });
    }

    // 审题模式：仅尚未生成成品游戏时先出题库并持久化会话
    if (!hasGameHtml && reviewFirst && !effectiveApprovedPlan) {
      try {
        setStatusText(
          imagesToSend.length > 0 ? `正在识别 ${imagesToSend.length} 张图片并抽取题目...` : '正在构思玩法和题目',
        );
        const res = await apiJson<{
          gameId: string;
          shortCode: string;
          plan: GamePlan;
          mathFixedCount: number;
          usage: {
            promptTokens: number;
            cachedTokens?: number;
            cacheWriteTokens?: number;
            completionTokens: number;
            reasoningTokens?: number;
          };
          creditsCost: number;
          balanceAfter: number;
        }>('/api/games/plan', {
          method: 'POST',
          body: JSON.stringify({
            prompt: trimmed,
            gameId,
            templateId: effectiveTemplateId,
            mode: generationMode,
            history: historyPayload,
            previousPlan: savedDraft?.plan ?? null,
            images: imagesToSend.length > 0 ? imagesToSend : undefined,
          }),
        });

        setGameId(res.gameId);
        setShortCode(res.shortCode);
        setTitle(res.plan.title);
        window.history.replaceState(null, '', `/game/${res.gameId}`);
        updateCredits(res.balanceAfter);
        setPendingPlan({ prompt: trimmed, plan: res.plan });
        pushMessage({
          role: 'assistant',
          text: `《${res.plan.title}》的玩法和 ${res.plan.items.length} 道题目准备好了。看一下题目，没问题就开始制作。`,
          plan: res.plan,
          mathFixedCount: res.mathFixedCount,
          meta: `策划 · ${usageText(
            res.usage.promptTokens,
            res.usage.completionTokens,
            res.creditsCost,
            res.usage.cachedTokens ?? 0,
            res.usage.reasoningTokens ?? 0,
            res.usage.cacheWriteTokens ?? 0,
          )}`,
        });
      } catch (err) {
        if (savedDraft) setPendingPlan(savedDraft);
        pushMessage({
          role: 'system',
          tone: 'error',
          text: err instanceof Error ? err.message : '题目没有生成出来，请再试一次',
        });
      } finally {
        setGenerating(false);
        setStatusText('');
      }
      return;
    }

    try {
      const { job } = await startGenerationJobApi({
        prompt: effectivePrompt,
        userDisplayText: approvedPlan ? null : trimmed,
        gameId,
        templateId: effectiveTemplateId,
        mode: generationMode,
        approvedPlan: effectiveApprovedPlan,
        previousPlan: !hasGameHtml ? (savedDraft?.plan ?? null) : null,
        history: historyPayload,
        images: !hasGameHtml && imagesToSend.length > 0 ? imagesToSend : undefined,
      });

      await attachToJob(job.jobId, {
        promptForDraft: effectivePrompt,
        initialPlan: effectiveApprovedPlan,
        hasGameHtml,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && typeof err.data?.activeJobId === 'string') {
        toast('已有任务正在后台生成，已为您自动续连进度');
        await attachToJob(err.data.activeJobId, { reconnected: true });
        return;
      }
      if (!hasGameHtml && savedDraft) {
        setPendingPlan(savedDraft);
      }
      pushMessage({
        role: 'system',
        tone: 'error',
        text: err instanceof Error ? err.message : '生成任务启动失败，请重试',
      });
      setGenerating(false);
      setStatusText('');
    }
  };

  // 自动执行从游戏市场点「立即开始生成」带入的模板
  useEffect(() => {
    const launch = pendingAutoStartRef.current;
    if (!launch || generating) return;
    pendingAutoStartRef.current = null;
    void runGenerate(launch.prompt, null, launch.templateId);
  });

  const handleCancelGeneration = async () => {
    const jid = activeJobIdRef.current;
    if (!jid || cancellingJob) return;
    setCancellingJob(true);
    try {
      await cancelGenerationJobApi(jid);
      toast('已停止本次生成');
    } catch (err) {
      toast(err instanceof Error ? err.message : '停止任务失败', 'error');
    } finally {
      setCancellingJob(false);
    }
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if ((!input.trim() && attachedImages.length === 0) || generating) return;
    const text = input.trim();
    const imgs = hasGameHtml ? [] : [...attachedImages];
    setInput('');
    setAttachedImages([]);
    void runGenerate(text, null, undefined, imgs);
  };

  const handleRepair = useCallback(
    async (errorInfo: string, auto: boolean) => {
      if (!gameId || repairing) return;
      setRepairing(true);
      setMessages((prev) => [
        ...prev,
        {
          id: `rep-start-${Date.now()}`,
          role: 'system',
          tone: 'repair',
          text: auto ? '预览时发现运行错误，正在免费自动修复' : '正在免费修复画面和点击问题',
        },
      ]);
      scrollToBottom();

      try {
        const res = await apiJson<{
          ok: boolean;
          versionId: number;
          versionNum: number;
          htmlCode: string;
        }>(`/api/games/${gameId}/repair`, {
          method: 'POST',
          body: JSON.stringify({ errorInfo, auto }),
        });
        setCurrentVersionId(res.versionId);
        setHtmlCode(res.htmlCode);
        setMessages((prev) => [
          ...prev,
          {
            id: `rep-ok-${Date.now()}`,
            role: 'system',
            tone: 'success',
            text: `修复完成（v${res.versionNum}，免费），请再试玩一次`,
          },
        ]);
        void refreshVersions(gameId);
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            id: `rep-err-${Date.now()}`,
            role: 'system',
            tone: 'error',
            text: `修复没有成功：${err instanceof Error ? err.message : '未知错误'}。可以在下方描述具体问题再试。`,
          },
        ]);
      } finally {
        setRepairing(false);
        scrollToBottom();
      }
    },
    [gameId, repairing],
  );

  const handleSaveData = async (newData: Record<string, unknown>) => {
    if (!gameId) return;
    setSavingData(true);
    try {
      const res = await apiJson<{
        title: string;
        versionId: number;
        versionNum: number;
        htmlCode: string;
      }>(`/api/games/${gameId}/data`, {
        method: 'PATCH',
        body: JSON.stringify({ data: newData }),
      });
      setTitle(res.title);
      setCurrentVersionId(res.versionId);
      setHtmlCode(res.htmlCode);
      pushMessage({ role: 'system', tone: 'data', text: `题目已更新（v${res.versionNum}，免费）` });
      toast('题目已更新');
      void refreshVersions(gameId);
    } finally {
      setSavingData(false);
    }
  };

  const handleRollback = async (versionId: number) => {
    if (!gameId) return;
    setRollingBack(true);
    try {
      const res = await apiJson<{ version: { id: number; versionNum: number; htmlCode: string } }>(
        `/api/games/${gameId}/rollback`,
        {
          method: 'POST',
          body: JSON.stringify({ versionId }),
        },
      );
      setCurrentVersionId(res.version.id);
      setHtmlCode(res.version.htmlCode);
      setShowVersions(false);
      pushMessage({ role: 'system', tone: 'rollback', text: `已恢复到 v${res.version.versionNum}` });
      toast(`已恢复到 v${res.version.versionNum}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : '恢复失败，请重试', 'error');
    } finally {
      setRollingBack(false);
    }
  };

  const handleClearMemory = async () => {
    if (!gameId || generating) return;
    if (!window.confirm('确定清空当前游戏的对话记忆吗？（不会删除已生成的游戏本身）')) return;
    try {
      await apiJson(`/api/games/${gameId}/messages`, { method: 'DELETE' });
      setMessages([]);
      setPendingPlan(null);
      toast('会话记忆已清空');
    } catch (err) {
      toast(err instanceof Error ? err.message : '清空失败', 'error');
    }
  };

  const hasGameHtml = Boolean(htmlCode);

  const trayActions = gameId && hasGameHtml ? (
    <>
      <button type="button" onClick={() => setShowDataModal(true)} className="btn btn-board btn-sm" title="直接改题目和文字，不扣积分">
        <PencilLine className="h-3.5 w-3.5" />
        改题
        <span className="rounded bg-chalk/20 px-1 text-[11px] font-semibold text-chalk">免费</span>
      </button>
      <button type="button" onClick={() => setShowVersions(true)} className="btn btn-board btn-sm">
        <History className="h-3.5 w-3.5" />
        历史
        <span className="tabular-nums text-board-text/60">{versions.length}</span>
      </button>
      <a href={`/api/games/${gameId}/export`} className="btn btn-board btn-sm" title="下载离线 .html，断网也能打开">
        <Download className="h-3.5 w-3.5" />
        导出
      </a>
      {shortCode && (
        <>
          <button
            type="button"
            onClick={() => setShowShareModal(true)}
            className="btn btn-board btn-sm"
            title="查看课堂码和分享链接"
          >
            课堂码
            <span className="font-bold tracking-wider text-white tabular-nums">{shortCode}</span>
          </button>
          <a href={`/play/${shortCode}`} target="_blank" rel="noreferrer" className="btn btn-chalk btn-sm ml-1">
            <Maximize2 className="h-3.5 w-3.5" />
            全屏上课
          </a>
        </>
      )}
    </>
  ) : null;

  return (
    <div className="mx-auto flex max-w-[1680px] flex-col gap-3 p-3 lg:h-[calc(100dvh-3.5rem)] lg:flex-row">
      {/* 左：对话创作区 */}
      <section className="panel flex h-[70vh] min-h-[480px] flex-col overflow-hidden lg:h-full lg:w-[400px] lg:min-h-0 xl:w-[440px]">
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
          <h2 className="truncate text-[15px] font-bold text-ink">{title || '新建课堂小游戏'}</h2>
          <div className="flex shrink-0 items-center gap-1.5">
            {gameId && messages.length > 0 && (
              <button
                type="button"
                onClick={() => void handleClearMemory()}
                className="btn btn-secondary btn-sm"
                title="清空本游戏的云端对话记忆"
              >
                清空记忆
              </button>
            )}
            {gameId && (
              <button type="button" onClick={() => navigate('/')} className="btn btn-secondary btn-sm">
                <Plus className="h-3.5 w-3.5" />
                新建
              </button>
            )}
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
          {messages.length === 0 ? (
            <div className="pt-2">
              <h3 className="font-kai text-[26px] leading-snug text-board">今天的课上想玩点什么？</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                写清楚年级、学科和课堂玩法就行，也可以直接粘贴一串题目或单词。
              </p>

              <div className="mt-6 flex items-center justify-between gap-2">
                <span className="text-[13px] font-semibold text-muted">
                  {teacherSubject
                    ? `为你匹配的${teacherSubject}模板（共 ${matchedTemplates.length} 套）`
                    : `试试这些模板（共 ${matchedTemplates.length} 套）`}
                </span>
                <div className="flex items-center gap-2.5">
                  {totalPages > 1 && (
                    <button
                      type="button"
                      onClick={() => setTemplatePage((p) => (p + 1) % totalPages)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-brand"
                    >
                      <RefreshCw className="h-3 w-3" />
                      换一批
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => navigate('/market')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                    游戏市场
                  </button>
                </div>
              </div>
              <ul className="mt-2 divide-y divide-line overflow-hidden rounded-xl border border-line">
                {visibleTemplates.map((tpl) => (
                  <li key={tpl.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTemplate({ id: tpl.id, name: tpl.name });
                        fillInput(tpl.defaultPrompt);
                      }}
                      className="group w-full px-3.5 py-3 text-left transition-colors hover:bg-paper"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-base leading-none">{tpl.emoji}</span>
                        <span
                          className={`shrink-0 rounded-md px-1.5 py-0.5 text-xs font-semibold ${
                            SUBJECT_TAG[tpl.subject] ?? 'bg-paper text-muted'
                          }`}
                        >
                          {tpl.grade}·{tpl.subject}
                        </span>
                        <span className="truncate text-sm font-semibold text-ink">{tpl.name}</span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-muted">
                        {tpl.defaultPrompt}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            messages.map((m) => <MessageRow key={m.id} m={m} />)
          )}

          {pendingPlan && !generating && (
            <div className="rounded-xl border border-brand/30 bg-brand-soft/60 p-3.5">
              <div className="text-[13px] font-semibold text-board">
                《{pendingPlan.plan.title}》的题目已保留，点下方按钮或直接说“继续”即可开始制作。
              </div>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => void runGenerate(pendingPlan.prompt, pendingPlan.plan)}
                  className="btn btn-primary flex-1"
                >
                  继续制作游戏
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPendingPlan(null);
                    fillInput(pendingPlan.prompt);
                  }}
                  className="btn btn-secondary"
                >
                  重新描述
                </button>
              </div>
            </div>
          )}

          {generating && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex max-w-[85%] items-center gap-2 rounded-2xl rounded-bl-md border border-line bg-paper px-3.5 py-2.5 text-sm text-muted">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-brand" />
                <span>{statusText || '正在生成'}</span>
              </div>
              {activeJobIdRef.current && (
                <button
                  type="button"
                  disabled={cancellingJob}
                  onClick={() => void handleCancelGeneration()}
                  className="inline-flex items-center gap-1 rounded-full border border-redink/30 bg-redink-soft px-2.5 py-1 text-xs font-semibold text-redink transition-colors hover:bg-redink hover:text-white disabled:opacity-60"
                >
                  <Square className="h-3 w-3 fill-current" />
                  {cancellingJob ? '停止中...' : '停止'}
                </button>
              )}
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {hasGameHtml && !generating && (
          <div className="flex items-center gap-1.5 overflow-x-auto border-t border-line px-3 py-2">
            <span className="shrink-0 text-xs text-faint">常用修改</span>
            {QUICK_TWEAKS.map((t) => (
              <button
                key={t.label}
                type="button"
                title={t.prompt}
                onClick={() => fillInput(t.prompt)}
                className="shrink-0 rounded-full border border-line bg-white px-2.5 py-1 text-xs font-medium text-muted transition-colors hover:border-brand/40 hover:text-brand"
              >
                {t.label}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={handleSubmit} className="border-t border-line p-3">
          {activeTemplate && !hasGameHtml && (
            <div className="mb-2 flex items-center justify-between rounded-lg border border-brand/25 bg-brand-soft/60 px-3 py-1.5 text-xs text-brand">
              <span className="truncate font-semibold">已选模板：《{activeTemplate.name}》</span>
              <button
                type="button"
                onClick={() => setActiveTemplate(null)}
                className="ml-2 rounded p-0.5 hover:bg-brand/10"
                title="取消模板绑定"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {attachedImages.length > 0 && !hasGameHtml && (
            <div className="mb-2 rounded-xl border border-line bg-paper/80 p-2">
              <div className="mb-1.5 flex items-center justify-between text-[11px] text-muted">
                <span>已附带 {attachedImages.length} / 3 张教材/习题图（AI 将先识题再做游戏）</span>
                <button
                  type="button"
                  onClick={() => setAttachedImages([])}
                  className="text-faint hover:text-redink"
                >
                  清空图片
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {attachedImages.map((src, idx) => (
                  <div
                    key={idx}
                    className="group relative h-14 w-14 overflow-hidden rounded-lg border border-line bg-white"
                  >
                    <img src={src} alt={`教材截图 ${idx + 1}`} className="h-full w-full object-cover" />
                    <button
                      type="button"
                      onClick={() =>
                        setAttachedImages((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label="移除图片"
                      className="absolute top-0.5 right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-black/65 text-white hover:bg-redink"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-xl border border-line-strong bg-white transition-colors focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void addImageFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <textarea
              ref={inputRef}
              rows={2}
              value={input}
              disabled={generating}
              aria-label={hasGameHtml ? '想怎么修改' : '描述你想要的小游戏'}
              onChange={(e) => setInput(e.target.value)}
              onPaste={(e) => {
                if (hasGameHtml || generating) return;
                const items = e.clipboardData?.items;
                if (!items) return;
                const files: File[] = [];
                for (let i = 0; i < items.length; i++) {
                  const it = items[i];
                  if (it.kind === 'file' && it.type.startsWith('image/')) {
                    const f = it.getAsFile();
                    if (f) files.push(f);
                  }
                }
                if (files.length > 0) {
                  e.preventDefault();
                  void addImageFiles(files);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder={
                hasGameHtml
                  ? '想改哪里？例如：倒计时改成 30 秒，换成海洋主题'
                  : pendingPlan
                    ? '输入“继续”直接制作，或补充要调整的题目和玩法'
                    : '输入年级、学科和玩法，或直接粘贴/上传教材、试卷截图（Ctrl+V）'
              }
              className="block max-h-[180px] w-full resize-none rounded-t-xl bg-transparent px-3.5 pt-3 pb-1 text-sm leading-relaxed text-ink placeholder:text-faint focus:outline-none disabled:opacity-60"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 px-2 pb-2 pl-3">
              <div className="flex flex-wrap items-center gap-2">
                {!hasGameHtml && (
                  <button
                    type="button"
                    disabled={generating || attachedImages.length >= 3}
                    onClick={() => fileInputRef.current?.click()}
                    title="上传或直接 Ctrl+V 粘贴课本/试卷截图，AI 自动识题做游戏（最多 3 张）"
                    className="inline-flex items-center gap-1 rounded-lg border border-line bg-paper px-2 py-1 text-xs font-semibold text-muted transition-colors hover:border-brand/40 hover:text-brand disabled:opacity-50"
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    <span>识图出题</span>
                  </button>
                )}

                {/* 快速 / 深度思考模式切换 */}
                <div
                  className="inline-flex rounded-lg border border-line bg-paper p-0.5 text-xs"
                  role="group"
                  aria-label="生成模式"
                >
                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => updateGenMode('fast')}
                    title="快速模式：关闭深度思考，约 20~60 秒出结果且更省积分"
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold transition-colors ${
                      generationMode === 'fast'
                        ? 'bg-white text-brand shadow-xs'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    <Zap className="h-3 w-3" />
                    快速
                  </button>
                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => updateGenMode('deep')}
                    title="深度模式：开启深度思考，复杂交互更精细（约 2~6 分钟）"
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold transition-colors ${
                      generationMode === 'deep'
                        ? 'bg-white text-brand shadow-xs'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    <Brain className="h-3 w-3" />
                    深度
                  </button>
                </div>

                {!hasGameHtml && (
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted select-none">
                    <input
                      type="checkbox"
                      checked={reviewFirst}
                      onChange={(e) => setReviewFirst(e.target.checked)}
                      className="peer sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className="relative h-4 w-7 rounded-full bg-line-strong transition-colors peer-checked:bg-brand peer-focus-visible:ring-2 peer-focus-visible:ring-brand peer-focus-visible:ring-offset-1 after:absolute after:top-0.5 after:left-0.5 after:h-3 after:w-3 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-3"
                    />
                    先看题目
                  </label>
                )}
              </div>

              {generating && activeJobIdRef.current ? (
                <button
                  type="button"
                  disabled={cancellingJob}
                  onClick={() => void handleCancelGeneration()}
                  className="btn btn-danger btn-sm ml-auto"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  {cancellingJob ? '停止中' : '停止生成'}
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={generating || (!input.trim() && (hasGameHtml || attachedImages.length === 0))}
                  className="btn btn-primary btn-sm ml-auto"
                >
                  {generating ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <SendHorizontal className="h-4 w-4" />
                  )}
                  {hasGameHtml ? '修改' : '生成'}
                </button>
              )}
            </div>
          </div>
        </form>
      </section>

      {/* 右：黑板预览区 */}
      <section className="flex h-[78vh] min-h-[440px] flex-1 flex-col lg:h-auto lg:min-h-0">
        <SandboxPreview
          htmlCode={htmlCode}
          title={title}
          versionId={currentVersionId}
          shortCode={shortCode}
          repairing={repairing}
          generatingText={generating ? statusText || '正在生成' : null}
          trayActions={trayActions}
          onAutoRepair={(err) => void handleRepair(err, true)}
          onManualRepair={(err) => void handleRepair(err, false)}
        />
      </section>

      {showDataModal && (
        <DataEditorModal
          htmlCode={htmlCode}
          saving={savingData}
          onClose={() => setShowDataModal(false)}
          onSave={handleSaveData}
        />
      )}

      {showShareModal && gameId && shortCode && (
        <ShareModal
          gameId={gameId}
          title={title}
          shortCode={shortCode}
          onClose={() => setShowShareModal(false)}
        />
      )}

      {showVersions && (
        <VersionDrawer
          versions={versions}
          currentVersionId={currentVersionId}
          rollingBack={rollingBack}
          onRollback={(vid) => void handleRollback(vid)}
          onClose={() => setShowVersions(false)}
        />
      )}
    </div>
  );
}

const NOTICE_ICON: Record<NoticeTone, { Icon: typeof CheckCircle2; cls: string }> = {
  success: { Icon: CheckCircle2, cls: 'text-brand' },
  error: { Icon: AlertCircle, cls: 'text-redink' },
  repair: { Icon: Wrench, cls: 'text-chalk-ink' },
  data: { Icon: PencilLine, cls: 'text-brand' },
  rollback: { Icon: RotateCcw, cls: 'text-muted' },
  info: { Icon: CheckCircle2, cls: 'text-muted' },
};

function MessageRow({ m }: { m: ChatItem }) {
  if (m.role === 'system') {
    const { Icon, cls } = NOTICE_ICON[m.tone ?? 'info'];
    if (m.tone === 'error') {
      return (
        <div className="flex gap-2 rounded-xl border border-redink/20 bg-redink-soft px-3.5 py-2.5 text-[13px] leading-relaxed text-redink">
          <Icon className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="whitespace-pre-wrap">{m.text}</span>
        </div>
      );
    }
    return (
      <div className="flex flex-col items-center gap-0.5 py-0.5 text-center">
        <div className="inline-flex max-w-full items-start gap-1.5 text-[13px] text-muted">
          <Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${cls}`} />
          <span className="line-clamp-3">{m.text}</span>
        </div>
        {m.meta && <span className="text-[11px] text-faint">{m.meta}</span>}
      </div>
    );
  }

  const isUser = m.role === 'user';
  return (
    <div className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
      <div
        className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
          isUser
            ? 'rounded-br-md bg-brand text-white'
            : 'rounded-bl-md border border-line bg-paper text-ink'
        }`}
      >
        {m.tone === 'success' && !isUser && (
          <CheckCircle2 className="mr-1 -mt-0.5 inline h-4 w-4 text-brand" />
        )}
        {m.images && m.images.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {m.images.map((src, idx) => (
              <img
                key={idx}
                src={src}
                alt={`教材图片 ${idx + 1}`}
                className="h-16 w-16 rounded-lg border border-white/25 object-cover"
              />
            ))}
          </div>
        )}
        <span className="whitespace-pre-wrap">{m.text}</span>
        {m.plan && m.plan.items.length > 0 && <PlanCard plan={m.plan} mathFixedCount={m.mathFixedCount} />}
      </div>
      {m.meta && <span className="mt-1 px-1 text-[11px] text-faint">{m.meta}</span>}
    </div>
  );
}

/** 题目预览：作业本横线样式 */
function PlanCard({ plan, mathFixedCount }: { plan: GamePlan; mathFixedCount?: number }) {
  const shown = plan.items.slice(0, 8);
  return (
    <div className="mt-3 overflow-hidden rounded-xl border border-line bg-white text-[13px]">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line bg-brand-soft/50 px-3 py-2">
        <span className="font-semibold text-board">
          {plan.grade}{plan.subject}，共 {plan.items.length} 题
        </span>
        {mathFixedCount ? (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-brand">
            <CheckCircle2 className="h-3.5 w-3.5" />
            已验算并改正 {mathFixedCount} 题
          </span>
        ) : null}
      </div>
      <ol className="max-h-44 overflow-y-auto px-3">
        {shown.map((it, i) => (
          <li
            key={i}
            className="flex items-baseline justify-between gap-3 border-b border-dashed border-line py-1.5 last:border-0"
          >
            <span className="min-w-0 truncate text-ink">
              <span className="mr-1.5 tabular-nums text-faint">{i + 1}</span>
              {it.question}
            </span>
            <span className="shrink-0 font-semibold text-brand">{it.answer}</span>
          </li>
        ))}
      </ol>
      {plan.items.length > shown.length && (
        <div className="border-t border-line px-3 py-1.5 text-center text-xs text-faint">
          还有 {plan.items.length - shown.length} 题，做好后点“改题”查看全部
        </div>
      )}
    </div>
  );
}
