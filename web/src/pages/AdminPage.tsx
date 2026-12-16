import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Coins,
  Cpu,
  ExternalLink,
  ListFilter,
  Pencil,
  Plus,
  RefreshCw,
  ScrollText,
  Search,
  Sparkles,
  Trash2,
  Unlink,
  Users,
} from 'lucide-react';
import {
  GAME_TEMPLATES,
  LLM_PRESETS,
  type AdminGameOption,
  type AdminStats,
  type AvailableModelInfo,
  type CreditLedgerItem,
  type ModelPricingItem,
  type SystemSettings,
  type TemplateDemo,
} from '@teacher-gen/shared';
import { useAuth } from '../context/AuthContext';
import { apiJson } from '../lib/api';
import { Modal } from '../components/ui/Modal';
import { useToast } from '../components/ui/Toast';

interface AdminUserRow {
  id: number;
  username: string;
  displayName: string;
  mustChangePassword: boolean;
  role: 'admin' | 'teacher';
  credits: number;
  isActive: boolean;
  createdAt: string;
  gameCount: number;
  totalTokens: number;
}

type AdminTab = 'stats' | 'users' | 'settings' | 'ledger' | 'demos';

const DEMO_SUBJECTS = ['全部', '数学', '语文', '英语', '科学', '通用'] as const;

export function AdminPage() {
  const { user: currentUser } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState<AdminTab>('users');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [ledger, setLedger] = useState<CreditLedgerItem[]>([]);
  const [settings, setSettings] = useState<
    (SystemSettings & { hasApiKey?: boolean; hasPlanApiKey?: boolean }) | null
  >(null);
  const [adminGames, setAdminGames] = useState<AdminGameOption[]>([]);
  const [templateDemos, setTemplateDemos] = useState<Record<string, TemplateDemo>>({});
  const [demoDraftGame, setDemoDraftGame] = useState<Record<string, string>>({});
  const [demoBusyId, setDemoBusyId] = useState<string | null>(null);
  const [demoSubject, setDemoSubject] = useState<(typeof DEMO_SUBJECTS)[number]>('全部');
  const [demoQuery, setDemoQuery] = useState('');

  const [savingSettings, setSavingSettings] = useState(false);
  const [testingLlm, setTestingLlm] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [testingPlanLlm, setTestingPlanLlm] = useState(false);
  const [planTestResult, setPlanTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  const [pricingList, setPricingList] = useState<ModelPricingItem[]>([]);
  const [priceForm, setPriceForm] = useState({
    model: '',
    inputPerM: '2',
    cacheHitPerM: '0.2',
    cacheWritePerM: '2',
    outputPerM: '8',
    note: '',
  });
  const [savingPrice, setSavingPrice] = useState(false);

  const [checkingModels, setCheckingModels] = useState<'main' | 'plan' | null>(null);
  const [availableModels, setAvailableModels] = useState<AvailableModelInfo[] | null>(null);
  const [modelsSourceTarget, setModelsSourceTarget] = useState<'main' | 'plan'>('main');
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [modelFilter, setModelFilter] = useState('');

  const [adjustTarget, setAdjustTarget] = useState<AdminUserRow | null>(null);
  const [adjustDelta, setAdjustDelta] = useState('100');
  const [adjustRemark, setAdjustRemark] = useState('管理员充值积分');

  const [newUser, setNewUser] = useState({ username: '', displayName: '', password: '', credits: '100' });
  const [resetTarget, setResetTarget] = useState<AdminUserRow | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadAll = async () => {
    const [sRes, uRes, cfgRes, lRes, gRes, dRes, pRes] = await Promise.all([
      apiJson<{ stats: AdminStats }>('/api/admin/stats'),
      apiJson<{ users: AdminUserRow[] }>('/api/admin/users'),
      apiJson<{ settings: SystemSettings & { hasApiKey?: boolean; hasPlanApiKey?: boolean } }>(
        '/api/admin/settings',
      ),
      apiJson<{ items: CreditLedgerItem[] }>('/api/admin/ledger'),
      apiJson<{ games: AdminGameOption[] }>('/api/admin/games'),
      apiJson<{ demos: Record<string, TemplateDemo> }>('/api/admin/template-demos'),
      apiJson<{ items: ModelPricingItem[] }>('/api/admin/model-pricing'),
    ]);
    setStats(sRes.stats);
    setUsers(uRes.users);
    setSettings(cfgRes.settings);
    setLedger(lRes.items);
    setAdminGames(gRes.games);
    setTemplateDemos(dRes.demos);
    setPricingList(pRes.items);
    setDemoDraftGame(() => {
      const next: Record<string, string> = {};
      for (const [tid, d] of Object.entries(dRes.demos)) {
        next[tid] = d.gameId;
      }
      return next;
    });
  };

  const pricingByModel = useMemo(() => {
    const map = new Map<string, ModelPricingItem>();
    for (const item of pricingList) {
      map.set(item.model.toLowerCase(), item);
    }
    return map;
  }, [pricingList]);

  const filteredAvailableModels = useMemo(() => {
    if (!availableModels) return [];
    const q = modelFilter.trim().toLowerCase();
    if (!q) return availableModels;
    return availableModels.filter(
      (m) => m.id.toLowerCase().includes(q) || (m.ownedBy ?? '').toLowerCase().includes(q),
    );
  }, [availableModels, modelFilter]);

  const handleCheckModels = async (target: 'main' | 'plan') => {
    if (!settings) return;
    setCheckingModels(target);
    setModelsError(null);
    setModelsSourceTarget(target);
    try {
      const res = await apiJson<{ ok: boolean; count: number; models: AvailableModelInfo[] }>(
        '/api/admin/list-models',
        {
          method: 'POST',
          body: JSON.stringify({
            target,
            llmBaseUrl:
              target === 'plan'
                ? settings.planLlmBaseUrl.trim() || settings.llmBaseUrl
                : settings.llmBaseUrl,
            llmApiKey:
              target === 'plan'
                ? settings.planLlmApiKey.trim() || settings.llmApiKey
                : settings.llmApiKey,
          }),
        },
      );
      setAvailableModels(res.models);
      setModelFilter('');
      toast(`已从 /v1/models 拉取到 ${res.count} 个可用模型`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '拉取可用模型失败';
      setModelsError(msg);
      toast(msg, 'error');
    } finally {
      setCheckingModels(null);
    }
  };

  const handleSavePricing = async () => {
    if (!priceForm.model.trim()) {
      toast('请填写模型名称', 'error');
      return;
    }
    setSavingPrice(true);
    try {
      const res = await apiJson<{ ok: boolean; items: ModelPricingItem[] }>(
        '/api/admin/model-pricing',
        {
          method: 'PUT',
          body: JSON.stringify({
            model: priceForm.model.trim(),
            inputPerM: Number(priceForm.inputPerM),
            cacheHitPerM: Number(priceForm.cacheHitPerM),
            cacheWritePerM: Number(priceForm.cacheWritePerM),
            outputPerM: Number(priceForm.outputPerM),
            note: priceForm.note.trim(),
          }),
        },
      );
      setPricingList(res.items);
      toast(`已保存模型 ${priceForm.model.trim()} 的独立单价`);
      setPriceForm({
        model: '',
        inputPerM: '2',
        cacheHitPerM: '0.2',
        cacheWritePerM: '2',
        outputPerM: '8',
        note: '',
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : '保存模型单价失败', 'error');
    } finally {
      setSavingPrice(false);
    }
  };

  const handleDeletePricing = async (model: string) => {
    try {
      const res = await apiJson<{ ok: boolean; items: ModelPricingItem[] }>(
        `/api/admin/model-pricing/${encodeURIComponent(model)}`,
        { method: 'DELETE' },
      );
      setPricingList(res.items);
      toast(`已删除 ${model} 的独立单价（将回退全局兜底价）`);
    } catch (err) {
      toast(err instanceof Error ? err.message : '删除失败', 'error');
    }
  };

  const prefillPricingForModel = (modelId: string) => {
    const existing = pricingByModel.get(modelId.toLowerCase());
    if (existing) {
      setPriceForm({
        model: existing.model,
        inputPerM: String(existing.inputPerM),
        cacheHitPerM: String(existing.cacheHitPerM),
        cacheWritePerM: String(existing.cacheWritePerM),
        outputPerM: String(existing.outputPerM),
        note: existing.note,
      });
    } else {
      setPriceForm({
        model: modelId,
        inputPerM: String(settings?.priceInputPerM ?? 2),
        cacheHitPerM: String(settings?.priceCacheHitPerM ?? 0.2),
        cacheWritePerM: String(settings?.priceInputPerM ?? 2),
        outputPerM: String(settings?.priceOutputPerM ?? 8),
        note: '',
      });
    }
    document.getElementById('model-pricing-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const filteredDemoTemplates = useMemo(() => {
    const q = demoQuery.trim().toLowerCase();
    return GAME_TEMPLATES.filter((t) => {
      if (demoSubject !== '全部' && t.subject !== demoSubject) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q)
      );
    });
  }, [demoSubject, demoQuery]);

  const handleBindDemo = async (templateId: string) => {
    const gameId = demoDraftGame[templateId];
    if (!gameId) {
      toast('请先从下拉框选择一个已完成的游戏', 'error');
      return;
    }
    setDemoBusyId(templateId);
    try {
      const res = await apiJson<{ ok: boolean; demo: TemplateDemo }>(
        `/api/admin/template-demos/${encodeURIComponent(templateId)}`,
        {
          method: 'PUT',
          body: JSON.stringify({ gameId }),
        },
      );
      setTemplateDemos((prev) => ({ ...prev, [templateId]: res.demo }));
      toast(`已绑定示范样板《${res.demo.title}》`);
    } catch (err) {
      toast(err instanceof Error ? err.message : '绑定失败', 'error');
    } finally {
      setDemoBusyId(null);
    }
  };

  const handleUnbindDemo = async (templateId: string) => {
    setDemoBusyId(templateId);
    try {
      await apiJson(`/api/admin/template-demos/${encodeURIComponent(templateId)}`, {
        method: 'DELETE',
      });
      setTemplateDemos((prev) => {
        const next = { ...prev };
        delete next[templateId];
        return next;
      });
      setDemoDraftGame((prev) => {
        const next = { ...prev };
        delete next[templateId];
        return next;
      });
      toast('已解除该模板的示范样板绑定');
    } catch (err) {
      toast(err instanceof Error ? err.message : '解绑失败', 'error');
    } finally {
      setDemoBusyId(null);
    }
  };

  useEffect(() => {
    void loadAll().catch((err) => toast(err instanceof Error ? err.message : '后台数据加载失败', 'error'));
  }, []);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSavingSettings(true);
    try {
      const res = await apiJson<{
        settings: SystemSettings & { hasApiKey?: boolean; hasPlanApiKey?: boolean };
      }>('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      setSettings(res.settings);
      toast('设置已保存，立即生效');
    } catch (err) {
      toast(err instanceof Error ? err.message : '保存失败，请重试', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleTestLlm = async () => {
    if (!settings) return;
    setTestingLlm(true);
    setTestResult(null);
    try {
      const res = await apiJson<{ ok: boolean; reply?: string; error?: string }>(
        '/api/admin/test-llm',
        {
          method: 'POST',
          body: JSON.stringify({
            llmBaseUrl: settings.llmBaseUrl,
            llmApiKey: settings.llmApiKey,
            llmModel: settings.llmModel,
          }),
        },
      );
      setTestResult({ ok: true, text: `连接成功，模型回复：${res.reply || 'OK'}` });
    } catch (err) {
      setTestResult({ ok: false, text: err instanceof Error ? err.message : '连接失败' });
    } finally {
      setTestingLlm(false);
    }
  };

  const handleTestPlanLlm = async () => {
    if (!settings) return;
    if (!settings.planLlmModel.trim()) {
      setPlanTestResult({ ok: false, text: '请先填写 Stage 1 策划/识图模型名称' });
      return;
    }
    setTestingPlanLlm(true);
    setPlanTestResult(null);
    try {
      const res = await apiJson<{ ok: boolean; reply?: string; model?: string; error?: string }>(
        '/api/admin/test-llm',
        {
          method: 'POST',
          body: JSON.stringify({
            target: 'plan',
            llmBaseUrl: settings.planLlmBaseUrl.trim() || settings.llmBaseUrl,
            llmApiKey: settings.planLlmApiKey.trim() || settings.llmApiKey,
            llmModel: settings.planLlmModel.trim(),
          }),
        },
      );
      setPlanTestResult({
        ok: true,
        text: `连接成功（${res.model || settings.planLlmModel}），模型回复：${res.reply || 'OK'}`,
      });
    } catch (err) {
      setPlanTestResult({ ok: false, text: err instanceof Error ? err.message : '连接失败' });
    } finally {
      setTestingPlanLlm(false);
    }
  };

  const handleAdjustCredits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    setActionError(null);
    try {
      await apiJson('/api/admin/credits', {
        method: 'POST',
        body: JSON.stringify({
          userId: adjustTarget.id,
          delta: Number(adjustDelta),
          remark: adjustRemark,
        }),
      });
      toast(`已为 ${adjustTarget.username} 调整 ${Number(adjustDelta) > 0 ? '+' : ''}${adjustDelta} 积分`);
      setAdjustTarget(null);
      await loadAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '操作失败');
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    try {
      await apiJson('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          username: newUser.username,
          displayName: newUser.displayName,
          password: newUser.password,
          credits: Number(newUser.credits),
        }),
      });
      toast(`已创建账号 ${newUser.displayName || newUser.username}`);
      setShowCreateUser(false);
      setNewUser({ username: '', displayName: '', password: '', credits: '100' });
      await loadAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '创建失败');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetBusy(true);
    setActionError(null);
    try {
      await apiJson(`/api/admin/users/${resetTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ newPassword: resetPassword }),
      });
      toast(`已重置 ${resetTarget.displayName} 的密码；请通过安全渠道转交临时密码`);
      setResetTarget(null);
      setResetPassword('');
      await loadAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '重置密码失败');
    } finally {
      setResetBusy(false);
    }
  };

  const toggleActive = async (u: AdminUserRow) => {
    try {
      await apiJson(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !u.isActive }),
      });
      toast(u.isActive ? `已禁用 ${u.username}` : `已启用 ${u.username}`);
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : '操作失败，请重试', 'error');
    }
  };

  const tabBtn = (id: AdminTab, label: string, Icon: typeof Users) => (
    <button
      type="button"
      onClick={() => setTab(id)}
      aria-pressed={tab === id}
      className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors ${
        tab === id ? 'bg-white text-board shadow-sm' : 'text-muted hover:text-ink'
      }`}
    >
      <Icon className="h-4 w-4" />
      {label}
    </button>
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-kai text-3xl text-board">管理后台</h1>
          <p className="mt-1.5 text-sm text-muted">管理教师账号和积分、大模型接口和扣费规则</p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          className="btn btn-secondary btn-sm"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          刷新数据
        </button>
      </div>

      {/* Quick KPI bar */}
      {stats && (
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="panel p-4">
            <div className="text-xs text-muted">注册用户</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-ink">{stats.totalUsers}</div>
          </div>
          <div className="panel p-4">
            <div className="text-xs text-muted">累计游戏 / 今日新增</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-ink">
              {stats.totalGames} <span className="text-sm font-semibold text-brand">+{stats.todayGames}</span>
            </div>
          </div>
          <div className="panel p-4">
            <div className="text-xs text-muted">累计消耗 Tokens</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-ink">
              {(stats.totalPromptTokens + stats.totalCompletionTokens).toLocaleString()}
            </div>
            <div className="mt-0.5 text-[11px] text-faint">今日 {stats.todayTokens.toLocaleString()}</div>
          </div>
          <div className="panel p-4">
            <div className="text-xs text-muted">累计抵扣积分</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-chalk-ink">
              {Number(stats.totalCreditsSpent).toFixed(2)}
            </div>
          </div>
        </div>
      )}

      <div className="mb-5 inline-flex flex-wrap gap-1 rounded-xl bg-[#e7ece5] p-1">
        {tabBtn('users', '用户与积分', Users)}
        {tabBtn('demos', '市场样板', Sparkles)}
        {tabBtn('settings', '模型与计费设置', Cpu)}
        {tabBtn('ledger', '全站 Token 流水', ScrollText)}
        {tabBtn('stats', '运行概览', Activity)}
      </div>

      {/* Users & Credits Tab */}
      {tab === 'users' && (
        <div className="panel overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="text-base font-bold text-ink">用户列表（共 {users.length} 人）</h2>
            <button
              type="button"
              onClick={() => {
                setActionError(null);
                setShowCreateUser(true);
              }}
              className="btn btn-primary btn-sm"
            >
              <Plus className="h-3.5 w-3.5" />
              新建教师账号
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-paper text-xs text-muted">
                <tr>
                  <th className="px-5 py-3">教师 / 登录名</th>
                  <th className="px-4 py-3">角色</th>
                  <th className="px-4 py-3">剩余积分</th>
                  <th className="px-4 py-3">游戏数</th>
                  <th className="px-4 py-3">累计 Tokens</th>
                  <th className="px-4 py-3">状态</th>
                  <th className="px-5 py-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-paper/70">
                    <td className="px-5 py-3"><div className="font-semibold text-ink">{u.displayName}</div><div className="mt-0.5 text-xs text-faint">登录名：{u.username}</div></td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                          u.role === 'admin'
                            ? 'bg-[#e6edf7] text-[#34558b]'
                            : 'bg-paper text-muted'
                        }`}
                      >
                        {u.role === 'admin' ? '管理员' : '教师'}
                      </span>
                    </td>
                    <td className="px-4 py-3 tabular-nums font-bold text-chalk-ink">
                      {Number(u.credits).toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-muted">{u.gameCount}</td>
                    <td className="px-4 py-3 tabular-nums text-xs text-muted">
                      {u.totalTokens.toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                            u.isActive ? 'bg-brand-soft text-brand' : 'bg-redink-soft text-redink'
                          }`}
                        >
                          {u.isActive ? '正常' : '已禁用'}
                        </span>
                        {u.isActive && u.mustChangePassword && (
                          <span className="rounded-full bg-chalk-soft px-2 py-0.5 text-xs font-semibold text-chalk-ink">待修改临时密码</span>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-end gap-2">
                      {u.id !== currentUser?.id && (
                        <button
                          type="button"
                          onClick={() => {
                            setActionError(null);
                            setResetTarget(u);
                            setResetPassword('');
                          }}
                          className="btn btn-secondary btn-sm"
                        >
                          重置密码
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setActionError(null);
                          setAdjustTarget(u);
                          setAdjustDelta('100');
                          setAdjustRemark('管理员充值积分');
                        }}
                        className="btn btn-sm border border-chalk/50 bg-chalk-soft text-chalk-ink hover:bg-[#f8e6b5]"
                      >
                        <Coins className="h-3.5 w-3.5" />
                        调积分
                      </button>
                      {u.role !== 'admin' && (
                        <button
                          type="button"
                          onClick={() => void toggleActive(u)}
                          className="btn btn-secondary btn-sm"
                        >
                          {u.isActive ? '禁用' : '启用'}
                        </button>
                      )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* LLM & Billing Settings Tab */}
      {tab === 'settings' && settings && (
        <form onSubmit={handleSaveSettings} className="space-y-5">
          <div className="panel p-6">
            <h2 className="text-base font-bold text-ink">大模型 API 配置（OpenAI 兼容协议）</h2>
            <p className="mt-1 text-xs text-muted">
              点击下方快捷预设自动填充 Base URL 和推荐模型，填入 API Key 即可全站生效
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              {LLM_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() =>
                    setSettings({
                      ...settings,
                      llmBaseUrl: p.baseUrl,
                      llmModel: p.defaultModel,
                    })
                  }
                  className={`rounded-[10px] border px-3 py-1.5 text-[13px] font-semibold transition-colors ${
                    settings.llmBaseUrl === p.baseUrl
                      ? 'border-brand bg-brand-soft text-brand'
                      : 'border-line bg-white text-muted hover:bg-paper'
                  }`}
                >
                  {p.name}
                </button>
              ))}
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="field-label">API Base URL</label>
                <input
                  value={settings.llmBaseUrl}
                  onChange={(e) => setSettings({ ...settings, llmBaseUrl: e.target.value })}
                  placeholder="https://api.deepseek.com/v1"
                  className="input"
                />
              </div>
              <div>
                <label className="field-label">
                  API Key {settings.hasApiKey ? '（已配置，留空或保持掩码则不修改）' : '（未配置）'}
                </label>
                <input
                  value={settings.llmApiKey}
                  onChange={(e) => setSettings({ ...settings, llmApiKey: e.target.value })}
                  placeholder="sk-..."
                  className="input font-mono"
                />
              </div>
              <div>
                <label className="field-label">模型名称 (Model)</label>
                <input
                  value={settings.llmModel}
                  onChange={(e) => setSettings({ ...settings, llmModel: e.target.value })}
                  placeholder="deepseek-chat"
                  className="input font-mono"
                />
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={testingLlm}
                onClick={() => void handleTestLlm()}
                className="btn btn-secondary btn-sm"
              >
                {testingLlm ? '测试中...' : '测试主模型连通性'}
              </button>
              <button
                type="button"
                disabled={checkingModels !== null}
                onClick={() => void handleCheckModels('main')}
                className="btn btn-secondary btn-sm"
                title="调用该接口的 GET /models（即 /v1/models）检查当前 Key 支持的全部模型"
              >
                <ListFilter className="h-3.5 w-3.5" />
                {checkingModels === 'main' ? '正在拉取模型...' : '检查可用模型 (/v1/models)'}
              </button>
              {testResult && (
                <span
                  className={`text-xs font-medium ${
                    testResult.ok ? 'text-brand' : 'text-redink'
                  }`}
                >
                  {testResult.text}
                </span>
              )}
            </div>

            {modelsError && (
              <div className="mt-3 rounded-xl border border-redink/20 bg-redink-soft px-3.5 py-2 text-xs text-redink">
                {modelsError}
              </div>
            )}

            {availableModels && (
              <div className="mt-4 rounded-xl border border-line bg-paper/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-ink">
                    可用模型列表（共 {availableModels.length} 个 · 来源：
                    {modelsSourceTarget === 'plan' ? 'Stage 1 接口' : '主模型接口'} `/models`）
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="relative w-48">
                      <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
                      <input
                        value={modelFilter}
                        onChange={(e) => setModelFilter(e.target.value)}
                        placeholder="搜索模型名..."
                        className="input h-8 pl-8 text-xs"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setAvailableModels(null)}
                      className="text-xs text-faint hover:text-ink"
                    >
                      收起
                    </button>
                  </div>
                </div>

                {filteredAvailableModels.length === 0 ? (
                  <p className="mt-3 text-xs text-faint">未找到匹配的模型</p>
                ) : (
                  <div className="mt-3 max-h-64 space-y-1.5 overflow-y-auto pr-1">
                    {filteredAvailableModels.map((m) => {
                      const priced = pricingByModel.get(m.id.toLowerCase());
                      const isMain = settings.llmModel.trim() === m.id;
                      const isPlan = settings.planLlmModel.trim() === m.id;
                      return (
                        <div
                          key={m.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-white px-3 py-2 text-xs"
                        >
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <span className="font-mono font-semibold text-ink">{m.id}</span>
                            {isMain && (
                              <span className="rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand">
                                当前主模型
                              </span>
                            )}
                            {isPlan && (
                              <span className="rounded bg-chalk-soft px-1.5 py-0.5 text-[10px] font-semibold text-chalk-ink">
                                当前 Stage 1
                              </span>
                            )}
                            {priced ? (
                              <span className="text-[11px] text-brand">
                                已定价 ¥{priced.inputPerM} / ¥{priced.cacheHitPerM} / ¥{priced.outputPerM}
                              </span>
                            ) : (
                              <span className="text-[11px] text-faint">未单独定价（走兜底价）</span>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setSettings({ ...settings, llmModel: m.id });
                                toast(`已填入主模型：${m.id}（别忘了点下方保存）`);
                              }}
                              className="rounded-md border border-line px-2 py-1 text-[11px] font-medium text-ink hover:border-brand hover:text-brand"
                            >
                              设为主模型
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSettings({ ...settings, planLlmModel: m.id });
                                toast(`已填入 Stage 1 模型：${m.id}（别忘了点下方保存）`);
                              }}
                              className="rounded-md border border-line px-2 py-1 text-[11px] font-medium text-ink hover:border-brand hover:text-brand"
                            >
                              设为 Stage 1
                            </button>
                            <button
                              type="button"
                              onClick={() => prefillPricingForModel(m.id)}
                              className="rounded-md border border-line bg-paper px-2 py-1 text-[11px] font-medium text-muted hover:text-ink"
                            >
                              {priced ? '改单价' : '配单价'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Dual-Model Routing Card */}
          <div className="panel p-6">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-ink">
                  双模型路由：Stage 1 策划与识图模型（可选）
                </h2>
                <p className="mt-1 text-xs text-muted">
                  留空「策划/识图模型名称」时，Stage 1 与 Stage 2 共用上方主模型；填写后，题库策划与「教材截图识题」自动走该模型，生成游戏代码仍走上方主模型，实现视觉识题与降本提速。
                </p>
              </div>
              {settings.planLlmModel.trim() && (
                <button
                  type="button"
                  onClick={() =>
                    setSettings({
                      ...settings,
                      planLlmModel: '',
                      planLlmBaseUrl: '',
                      planLlmApiKey: '',
                    })
                  }
                  className="btn btn-secondary btn-sm shrink-0"
                >
                  清空并复用主模型
                </button>
              )}
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="field-label">Stage 1 策划/识图模型名称（留空则复用主模型）</label>
                <input
                  value={settings.planLlmModel}
                  onChange={(e) => setSettings({ ...settings, planLlmModel: e.target.value })}
                  placeholder="例如：glm-5.3-flash / gemini-2.5-flash / qwen-vl-plus"
                  className="input font-mono"
                />
              </div>
              <div>
                <label className="field-label">Stage 1 专属 Base URL（可选，留空复用主接口）</label>
                <input
                  value={settings.planLlmBaseUrl}
                  onChange={(e) => setSettings({ ...settings, planLlmBaseUrl: e.target.value })}
                  placeholder="留空则使用主模型 Base URL"
                  className="input"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="field-label">
                  Stage 1 专属 API Key（可选，留空复用主 Key{settings.hasPlanApiKey ? ' · 已配置独立 Key' : ''}）
                </label>
                <input
                  value={settings.planLlmApiKey}
                  onChange={(e) => setSettings({ ...settings, planLlmApiKey: e.target.value })}
                  placeholder="留空则使用主模型 API Key"
                  className="input font-mono"
                />
              </div>
            </div>

            {settings.planLlmModel.trim() && (
              <div className="mt-4 rounded-xl border border-line bg-paper/70 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink">
                    Stage 1 模型独立单价（用于双模型分段精准算积分，单位：元 / 1M tokens）
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setSettings({
                        ...settings,
                        planPriceInputPerM: settings.priceInputPerM,
                        planPriceCacheHitPerM: settings.priceCacheHitPerM,
                        planPriceOutputPerM: settings.priceOutputPerM,
                      })
                    }
                    className="text-xs font-semibold text-brand hover:underline"
                  >
                    复制主模型单价
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="field-label">未命中输入价</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={settings.planPriceInputPerM}
                      onChange={(e) =>
                        setSettings({ ...settings, planPriceInputPerM: Number(e.target.value) })
                      }
                      className="input tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="field-label">缓存命中价</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={settings.planPriceCacheHitPerM}
                      onChange={(e) =>
                        setSettings({ ...settings, planPriceCacheHitPerM: Number(e.target.value) })
                      }
                      className="input tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="field-label">输出价</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={settings.planPriceOutputPerM}
                      onChange={(e) =>
                        setSettings({ ...settings, planPriceOutputPerM: Number(e.target.value) })
                      }
                      className="input tabular-nums"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={testingPlanLlm || !settings.planLlmModel.trim()}
                onClick={() => void handleTestPlanLlm()}
                className="btn btn-secondary btn-sm"
              >
                {testingPlanLlm ? '测试中...' : '测试 Stage 1 模型连通性'}
              </button>
              <button
                type="button"
                disabled={checkingModels !== null}
                onClick={() => void handleCheckModels('plan')}
                className="btn btn-secondary btn-sm"
              >
                <ListFilter className="h-3.5 w-3.5" />
                {checkingModels === 'plan' ? '正在拉取...' : '检查 Stage 1 可用模型'}
              </button>
              {planTestResult && (
                <span
                  className={`text-xs font-medium ${
                    planTestResult.ok ? 'text-brand' : 'text-redink'
                  }`}
                >
                  {planTestResult.text}
                </span>
              )}
            </div>
          </div>

          {/* Per-Model Independent Pricing Table */}
          <div id="model-pricing-card" className="panel p-6">
            <div>
              <h2 className="text-base font-bold text-ink">
                按模型独立价格表（官方单价 · 元 / 1M tokens）
              </h2>
              <p className="mt-1 text-xs text-muted">
                完全对标官方 API 精确计费：每次调用优先按实际模型名匹配本表中的「未命中输入 / 缓存命中 / 缓存写入 / 输出」单价（保留 0.01 积分精度，不再向上取整）；未在本表配置的模型将自动使用下方兜底单价。
              </p>
            </div>

            {/* Quick Add / Edit Row */}
            <div className="mt-4 rounded-xl border border-line bg-paper/70 p-4">
              <div className="mb-2.5 text-xs font-semibold text-ink">
                新增或修改单个模型单价（填写已有模型名将直接更新）
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
                <div className="lg:col-span-2">
                  <label className="field-label">模型名称</label>
                  <input
                    value={priceForm.model}
                    onChange={(e) => setPriceForm({ ...priceForm, model: e.target.value })}
                    placeholder="例如：deepseek-v4.1-flash-1017"
                    className="input font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="field-label">未命中输入 (¥/M)</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={priceForm.inputPerM}
                    onChange={(e) => setPriceForm({ ...priceForm, inputPerM: e.target.value })}
                    className="input text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="field-label">缓存命中 (¥/M)</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={priceForm.cacheHitPerM}
                    onChange={(e) => setPriceForm({ ...priceForm, cacheHitPerM: e.target.value })}
                    className="input text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="field-label">缓存写入 (¥/M)</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={priceForm.cacheWritePerM}
                    onChange={(e) => setPriceForm({ ...priceForm, cacheWritePerM: e.target.value })}
                    className="input text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="field-label">输出含思考 (¥/M)</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={priceForm.outputPerM}
                    onChange={(e) => setPriceForm({ ...priceForm, outputPerM: e.target.value })}
                    className="input text-xs tabular-nums"
                  />
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  value={priceForm.note}
                  onChange={(e) => setPriceForm({ ...priceForm, note: e.target.value })}
                  placeholder="可选备注（例如：中转站实付价 / 视觉识图专用）"
                  className="input h-9 flex-1 text-xs"
                />
                <button
                  type="button"
                  disabled={savingPrice || !priceForm.model.trim()}
                  onClick={() => void handleSavePricing()}
                  className="btn btn-primary btn-sm shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {savingPrice ? '保存中...' : '保存到价格表'}
                </button>
              </div>
            </div>

            <div className="mt-4 overflow-x-auto rounded-xl border border-line">
              <table className="w-full text-left text-xs">
                <thead className="bg-paper text-muted">
                  <tr>
                    <th className="px-3.5 py-2.5">模型名称</th>
                    <th className="px-3.5 py-2.5 text-right">输入 (¥/M)</th>
                    <th className="px-3.5 py-2.5 text-right">缓存命中 (¥/M)</th>
                    <th className="px-3.5 py-2.5 text-right">缓存写入 (¥/M)</th>
                    <th className="px-3.5 py-2.5 text-right">输出 (¥/M)</th>
                    <th className="px-3.5 py-2.5">备注</th>
                    <th className="px-3.5 py-2.5 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line bg-white">
                  {pricingList.map((p) => {
                    const activeMain = settings.llmModel.trim().toLowerCase() === p.model.toLowerCase();
                    const activePlan = settings.planLlmModel.trim().toLowerCase() === p.model.toLowerCase();
                    return (
                      <tr key={p.model} className={activeMain || activePlan ? 'bg-brand-soft/25' : ''}>
                        <td className="px-3.5 py-2.5 font-mono font-semibold text-ink">
                          {p.model}
                          {activeMain && (
                            <span className="ml-1.5 rounded bg-brand-soft px-1.5 py-0.5 font-sans text-[10px] text-brand">
                              主模型
                            </span>
                          )}
                          {activePlan && (
                            <span className="ml-1.5 rounded bg-chalk-soft px-1.5 py-0.5 font-sans text-[10px] text-chalk-ink">
                              Stage 1
                            </span>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 text-right tabular-nums">¥{p.inputPerM}</td>
                        <td className="px-3.5 py-2.5 text-right tabular-nums text-brand">¥{p.cacheHitPerM}</td>
                        <td className="px-3.5 py-2.5 text-right tabular-nums text-muted">¥{p.cacheWritePerM}</td>
                        <td className="px-3.5 py-2.5 text-right tabular-nums font-semibold">¥{p.outputPerM}</td>
                        <td className="px-3.5 py-2.5 text-faint">{p.note || '-'}</td>
                        <td className="px-3.5 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => prefillPricingForModel(p.model)}
                              className="rounded p-1 text-muted hover:bg-paper hover:text-ink"
                              title="编辑单价"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeletePricing(p.model)}
                              className="rounded p-1 text-faint hover:bg-redink-soft hover:text-redink"
                              title="删除此模型单价"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="panel p-6">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-ink">倍率、汇率、兜底单价与注册设置</h2>
                <p className="mt-1 text-xs text-muted">
                  精确公式：官方费用(元) = (未命中输入×输入价 + 缓存命中×缓存价 + 缓存写入×写入价 + 输出含思考×输出价) ÷ 100万；扣除积分 = 四舍五入至 0.01(官方费用 × 倍率 × 积分汇率)
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setSettings({
                    ...settings,
                    priceInputPerM: 2,
                    priceCacheHitPerM: 0.04,
                    priceOutputPerM: 8,
                    creditsPerYuan: 100,
                    priceMarkup: 1.5,
                  })
                }
                className="btn btn-secondary btn-sm shrink-0"
              >
                恢复 DeepSeek 默认价 (2 / 0.04 / 8)
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="field-label">未命中输入单价（元 / 1M tokens）</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={settings.priceInputPerM}
                  onChange={(e) =>
                    setSettings({ ...settings, priceInputPerM: Number(e.target.value) })
                  }
                  className="input tabular-nums"
                />
              </div>
              <div>
                <label className="field-label">缓存命中单价（元 / 1M tokens）</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={settings.priceCacheHitPerM}
                  onChange={(e) =>
                    setSettings({ ...settings, priceCacheHitPerM: Number(e.target.value) })
                  }
                  className="input tabular-nums"
                />
              </div>
              <div>
                <label className="field-label">输出单价（元 / 1M tokens）</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={settings.priceOutputPerM}
                  onChange={(e) =>
                    setSettings({ ...settings, priceOutputPerM: Number(e.target.value) })
                  }
                  className="input tabular-nums"
                />
              </div>
              <div>
                <label className="field-label">积分汇率（1 元等于多少积分）</label>
                <input
                  type="number"
                  min={1}
                  value={settings.creditsPerYuan}
                  onChange={(e) =>
                    setSettings({ ...settings, creditsPerYuan: Number(e.target.value) })
                  }
                  className="input tabular-nums"
                />
              </div>
              <div>
                <label className="field-label">售价倍率（官方价格 × 倍率）</label>
                <input
                  type="number"
                  step="0.1"
                  min={0.1}
                  value={settings.priceMarkup}
                  onChange={(e) =>
                    setSettings({ ...settings, priceMarkup: Number(e.target.value) })
                  }
                  className="input tabular-nums"
                />
              </div>
              <div>
                <label className="field-label">新用户注册赠送积分</label>
                <input
                  type="number"
                  min={0}
                  value={settings.initialRegisterCredits}
                  onChange={(e) =>
                    setSettings({ ...settings, initialRegisterCredits: Number(e.target.value) })
                  }
                  className="input tabular-nums"
                />
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-line bg-paper px-3.5 py-2.5 text-xs text-muted">
              当前兜底规则精确试算：假设一次生成消耗 3,000 未命中输入 + 2,000 缓存命中 + 10,000 输出 tokens，官方成本约 ¥
              {(
                (3000 * settings.priceInputPerM +
                  2000 * settings.priceCacheHitPerM +
                  10000 * settings.priceOutputPerM) /
                1_000_000
              ).toFixed(4)}
              ，按 ×{settings.priceMarkup}（{settings.creditsPerYuan} 积分 = 1 元）将精确扣除{' '}
              <strong className="text-brand">
                {(
                  Math.round(
                    (((3000 * settings.priceInputPerM +
                      2000 * settings.priceCacheHitPerM +
                      10000 * settings.priceOutputPerM) /
                      1_000_000) *
                      settings.priceMarkup *
                      settings.creditsPerYuan) *
                      100,
                  ) / 100
                ).toFixed(2)}{' '}
                积分
              </strong>
              （精确到 0.01 积分 = ¥{(0.01 / settings.creditsPerYuan).toFixed(4)}）。
            </div>

            <div className="mt-4 space-y-3 rounded-xl border border-line bg-paper/60 p-4">
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-ink">
                <input
                  type="checkbox"
                  checked={settings.allowRegistration}
                  onChange={(e) =>
                    setSettings({ ...settings, allowRegistration: e.target.checked })
                  }
                  className="h-4 w-4 accent-brand"
                />
                <span>开放新教师自助注册</span>
              </label>

              {settings.allowRegistration && (
                <div className="max-w-md">
                  <div className="flex items-center justify-between gap-2">
                    <label className="field-label mb-1">
                      注册邀请码（可选，留空表示开放自由注册）
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const code = `EDU-${Math.floor(100000 + Math.random() * 900000)}`;
                        setSettings({ ...settings, registrationInviteCode: code });
                      }}
                      className="text-xs font-semibold text-brand hover:underline"
                    >
                      随机生成
                    </button>
                  </div>
                  <input
                    value={settings.registrationInviteCode ?? ''}
                    onChange={(e) =>
                      setSettings({ ...settings, registrationInviteCode: e.target.value })
                    }
                    placeholder="例如：EDU-2026（填写后仅凭邀请码可注册，防公网刷号）"
                    className="input font-mono text-sm"
                  />
                </div>
              )}
            </div>

            <div className="mt-5 flex items-center gap-3">
              <button
                type="submit"
                disabled={savingSettings}
                className="btn btn-primary"
              >
                {savingSettings ? '保存中...' : '保存全部设置'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Ledger Tab */}
      {tab === 'ledger' && (
        <div className="panel overflow-hidden">
          <div className="border-b border-line px-5 py-4">
            <h2 className="text-base font-bold text-ink">最近 100 条官方级 Token 与精确积分流水</h2>
            <p className="mt-0.5 text-xs text-muted">
              完整拆列未命中输入、缓存命中（含命中率）、缓存写入、思考 Token 与正文输出，以及对应的官方折算成本。
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-paper text-muted">
                <tr>
                  <th className="px-4 py-3">时间</th>
                  <th className="px-4 py-3">用户</th>
                  <th className="px-4 py-3">说明 / 模型</th>
                  <th className="px-4 py-3">输入（未命中 / 缓存命中）</th>
                  <th className="px-4 py-3">输出（正文 / 思考）</th>
                  <th className="px-4 py-3 text-right">官方成本</th>
                  <th className="px-4 py-3 text-right">积分变动</th>
                  <th className="px-4 py-3 text-right">余额</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {ledger.map((l) => {
                  const cacheWrite = l.cacheWriteTokens ?? 0;
                  const uncached = Math.max(0, l.promptTokens - l.cachedTokens - cacheWrite);
                  const hitRate =
                    l.promptTokens > 0 ? Math.round((l.cachedTokens / l.promptTokens) * 100) : 0;
                  const reasoning = l.reasoningTokens ?? 0;
                  const visibleOut = Math.max(0, l.completionTokens - reasoning);
                  const hasTokens = l.promptTokens + l.completionTokens > 0;
                  return (
                    <tr key={l.id}>
                      <td className="whitespace-nowrap px-4 py-2.5 text-faint">{l.createdAt}</td>
                      <td className="whitespace-nowrap px-4 py-2.5 font-semibold text-ink">{l.username}</td>
                      <td className="px-4 py-2.5 text-muted">
                        <div>{l.remark || l.actionType}</div>
                        {l.modelName && (
                          <div className="mt-0.5 font-mono text-[11px] text-faint">{l.modelName}</div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-muted">
                        {hasTokens ? (
                          <div>
                            <span>未命中 {uncached.toLocaleString()}</span>
                            <span
                              className={`ml-1.5 ${
                                l.cachedTokens > 0 ? 'font-semibold text-brand' : 'text-faint'
                              }`}
                            >
                              · 命中 {l.cachedTokens.toLocaleString()} ({hitRate}%)
                            </span>
                            {cacheWrite > 0 && (
                              <span className="ml-1.5 text-chalk-ink">
                                · 写入 {cacheWrite.toLocaleString()}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-faint">-</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-muted">
                        {hasTokens ? (
                          <div>
                            <span>{l.completionTokens.toLocaleString()}</span>
                            {reasoning > 0 && (
                              <span className="ml-1.5 text-[11px] text-faint">
                                (正文 {visibleOut.toLocaleString()} + 思考 {reasoning.toLocaleString()})
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-faint">-</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-faint">
                        {l.officialYuan && l.officialYuan > 0 ? `¥${l.officialYuan.toFixed(4)}` : '-'}
                      </td>
                      <td
                        className={`whitespace-nowrap px-4 py-2.5 text-right tabular-nums font-bold ${
                          l.deltaCredits > 0
                            ? 'text-brand'
                            : l.deltaCredits < 0
                              ? 'text-redink'
                              : 'text-faint'
                        }`}
                      >
                        {l.deltaCredits > 0
                          ? `+${l.deltaCredits.toFixed(2)}`
                          : l.deltaCredits.toFixed(2)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-muted">
                        {l.balanceAfter.toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Stats overview tab */}
      {tab === 'stats' && stats && (
        <div className="panel p-6 text-sm text-muted">
          <h2 className="text-base font-bold text-ink">服务器与运行状态</h2>
          <ul className="mt-3 space-y-2">
            <li>数据库引擎：SQLite (WAL 模式，单文件存储于挂载目录 <code className="rounded bg-paper px-1.5 py-0.5">data/app.db</code>)</li>
            <li>累计生成版本数：{stats.totalVersions} 个版本</li>
            <li>累计输入 Tokens：{stats.totalPromptTokens.toLocaleString()}（其中缓存命中 {stats.totalCachedTokens.toLocaleString()}）</li>
            <li>累计输出 Tokens：{stats.totalCompletionTokens.toLocaleString()}</li>
          </ul>
        </div>
      )}

      {/* Market Playable Demos Tab */}
      {tab === 'demos' && (
        <div className="panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
            <div>
              <h2 className="text-base font-bold text-ink">
                游戏市场示范样板（已绑定 {Object.keys(templateDemos).length} / {GAME_TEMPLATES.length}）
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                将全站任意已跑通的成品游戏绑定为模板样板，老师在游戏市场即可直接试玩并一键「做同款」。
              </p>
            </div>
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
              <input
                value={demoQuery}
                onChange={(e) => setDemoQuery(e.target.value)}
                placeholder="筛选模板名称..."
                className="input h-9 pl-8 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 border-b border-line bg-paper/60 px-5 py-3">
            {DEMO_SUBJECTS.map((s) => {
              const active = demoSubject === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => setDemoSubject(s)}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-brand bg-brand text-white'
                      : 'border-line bg-white text-muted hover:text-ink'
                  }`}
                >
                  {s}
                </button>
              );
            })}
            <span className="ml-auto text-xs text-faint">
              全站可选成品游戏：{adminGames.length} 个
            </span>
          </div>

          {adminGames.length === 0 ? (
            <div className="px-5 py-12 text-center text-sm text-muted">
              当前还没有已生成的成品游戏，请先在工作台生成至少 1 个小游戏后再绑定为市场样板。
            </div>
          ) : (
            <div className="divide-y divide-line">
              {filteredDemoTemplates.map((tpl) => {
                const bound = templateDemos[tpl.id];
                const selectedGameId = demoDraftGame[tpl.id] ?? bound?.gameId ?? '';
                const busy = demoBusyId === tpl.id;
                const unchanged = Boolean(bound && selectedGameId === bound.gameId);
                return (
                  <div
                    key={tpl.id}
                    className="flex flex-col gap-3 px-5 py-3.5 lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-paper text-xl">
                        {tpl.emoji}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-ink">{tpl.name}</span>
                          <span className="rounded bg-paper px-1.5 py-0.5 text-[11px] font-medium text-muted">
                            {tpl.subject} · {tpl.grade}
                          </span>
                          {bound && (
                            <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand">
                              已绑定：{bound.title}（{bound.shortCode}）
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-xs text-faint">{tpl.tagline}</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
                      <select
                        value={selectedGameId}
                        onChange={(e) =>
                          setDemoDraftGame((prev) => ({ ...prev, [tpl.id]: e.target.value }))
                        }
                        aria-label={`为 ${tpl.name} 选择示范游戏`}
                        className="input h-9 w-full min-w-[220px] text-xs sm:w-64"
                      >
                        <option value="">-- 选择成品游戏作为样板 --</option>
                        {adminGames.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.title}（{g.shortCode} · {g.username}）
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        disabled={busy || !selectedGameId || unchanged}
                        onClick={() => void handleBindDemo(tpl.id)}
                        className="btn btn-primary btn-sm"
                      >
                        {busy ? '处理中...' : bound ? '更新绑定' : '设为样板'}
                      </button>

                      {bound && (
                        <>
                          <a
                            href={`/play/${bound.shortCode}`}
                            target="_blank"
                            rel="noreferrer"
                            className="btn btn-secondary btn-sm"
                            title="新窗口试玩当前样板"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            试玩
                          </a>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleUnbindDemo(tpl.id)}
                            className="btn btn-ghost btn-sm px-2 hover:bg-redink-soft hover:text-redink"
                            title="解除样板绑定"
                          >
                            <Unlink className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {adjustTarget && (
        <Modal
          title={`调整积分：${adjustTarget.username}`}
          description={`当前 ${Number(adjustTarget.credits).toFixed(2)} 积分`}
          onClose={() => setAdjustTarget(null)}
          size="sm"
        >
          <form onSubmit={handleAdjustCredits} className="space-y-4 p-5">
            <div>
              <label className="field-label" htmlFor="adj-delta">增减数量（正数充值，负数扣减，支持 0.01 精度）</label>
              <input
                id="adj-delta"
                type="number"
                step="0.01"
                required
                value={adjustDelta}
                onChange={(e) => setAdjustDelta(e.target.value)}
                className="input tabular-nums"
              />
            </div>
            <div>
              <label className="field-label" htmlFor="adj-remark">备注</label>
              <input
                id="adj-remark"
                value={adjustRemark}
                onChange={(e) => setAdjustRemark(e.target.value)}
                className="input"
              />
            </div>
            {actionError && <p className="text-[13px] text-redink">{actionError}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setAdjustTarget(null)} className="btn btn-secondary">
                取消
              </button>
              <button type="submit" className="btn btn-primary">
                确认调整
              </button>
            </div>
          </form>
        </Modal>
      )}

      {resetTarget && (
        <Modal
          title={`重置密码：${resetTarget.displayName}`}
          description="该教师下次登录时必须修改密码；其他已登录设备会立即失效。请通过安全渠道单独告知临时密码。"
          onClose={() => !resetBusy && setResetTarget(null)}
          size="sm"
          dismissible={!resetBusy}
        >
          <form onSubmit={(e) => void handleResetPassword(e)} className="space-y-4 p-5">
            <div>
              <label className="field-label" htmlFor="reset-user-password">新临时密码（6~64 位）</label>
              <input
                id="reset-user-password"
                type="password"
                required
                minLength={6}
                maxLength={64}
                autoComplete="new-password"
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                className="input"
                autoFocus
              />
            </div>
            {actionError && <p role="alert" className="text-[13px] text-redink">{actionError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setResetTarget(null)} className="btn btn-secondary" disabled={resetBusy}>取消</button>
              <button type="submit" className="btn btn-primary" disabled={resetBusy}>{resetBusy ? '正在重置…' : '重置并退出其他设备'}</button>
            </div>
          </form>
        </Modal>
      )}

      {showCreateUser && (
        <Modal title="新建教师账号" onClose={() => setShowCreateUser(false)} size="sm">
          <form onSubmit={handleCreateUser} className="space-y-4 p-5">
            <div>
              <label className="field-label" htmlFor="nu-name">登录用户名</label>
              <input
                id="nu-name"
                required
                minLength={2}
                maxLength={24}
                pattern="[A-Za-z0-9_一-龥]{2,24}"
                title="2~24 位中英文、数字或下划线"
                autoComplete="username"
                value={newUser.username}
                onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
                className="input"
              />
            </div>
            <div>
              <label className="field-label" htmlFor="nu-display-name">显示名称</label>
              <input
                id="nu-display-name"
                required
                maxLength={40}
                autoComplete="name"
                value={newUser.displayName}
                onChange={(e) => setNewUser({ ...newUser, displayName: e.target.value })}
                className="input"
              />
            </div>
            <div>
              <label className="field-label" htmlFor="nu-pass">初始密码（至少 6 位，首次登录需修改）</label>
              <input
                id="nu-pass"
                required
                type="password"
                minLength={6}
                maxLength={64}
                autoComplete="new-password"
                value={newUser.password}
                onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                className="input"
              />
            </div>
            <div>
              <label className="field-label" htmlFor="nu-credits">初始积分</label>
              <input
                id="nu-credits"
                type="number"
                min={0}
                value={newUser.credits}
                onChange={(e) => setNewUser({ ...newUser, credits: e.target.value })}
                className="input tabular-nums"
              />
            </div>
            {actionError && <p className="text-[13px] text-redink">{actionError}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setShowCreateUser(false)} className="btn btn-secondary">
                取消
              </button>
              <button type="submit" className="btn btn-primary">
                创建账号
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
