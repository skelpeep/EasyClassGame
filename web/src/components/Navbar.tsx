import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  Coins,
  FolderOpen,
  KeyRound,
  LayoutGrid,
  Loader2,
  LogOut,
  MonitorPlay,
  Settings,
  Sparkles,
  UserRound,
} from 'lucide-react';
import {
  TEACHER_SUBJECTS,
  type CreditLedgerItem,
  type GenerationJobSnapshot,
  type TeacherSubject,
} from '@teacher-gen/shared';
import { useAuth } from '../context/AuthContext';
import { apiJson, getActiveJobApi } from '../lib/api';
import { BrandMark } from './ui/Brand';
import { Modal } from './ui/Modal';
import { useToast } from './ui/Toast';

interface NavbarProps {
  path: string;
  navigate: (to: string) => void;
}

export function Navbar({ path, navigate }: NavbarProps) {
  const { user, updateProfile, logout, refreshUser } = useAuth();
  const toast = useToast();
  const [showLedger, setShowLedger] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profileSubject, setProfileSubject] = useState<TeacherSubject>('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [ledger, setLedger] = useState<CreditLedgerItem[]>([]);
  const [loadingLedger, setLoadingLedger] = useState(false);
  const [showChangePwd, setShowChangePwd] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPwd, setChangingPwd] = useState(false);
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [subjectOpen, setSubjectOpen] = useState(false);
  const [savingSubject, setSavingSubject] = useState(false);
  const [bgJob, setBgJob] = useState<GenerationJobSnapshot | null>(null);
  const subjectMenuRef = useRef<HTMLDivElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const accountMenuTriggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!user) {
      setShowChangePwd(false);
      setShowProfile(false);
      setAccountMenuOpen(false);
      return;
    }
    if (user.mustChangePassword) {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwdError(null);
      setShowChangePwd(true);
    }
  }, [user, user?.mustChangePassword]);
  const isOnWorkbench = path === '/' || path.startsWith('/game/');

  useEffect(() => {
    if (!user || user.mustChangePassword || isOnWorkbench) {
      setBgJob(null);
      return;
    }
    let cancelled = false;
    const poll = async () => {
      try {
        const { job } = await getActiveJobApi();
        if (!cancelled) setBgJob(job);
      } catch {
        // ignore transient errors
      }
    };
    void poll();
    const timer = setInterval(poll, 8000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [user, isOnWorkbench]);

  useEffect(() => {
    if (!subjectOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (subjectMenuRef.current && !subjectMenuRef.current.contains(e.target as Node)) {
        setSubjectOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSubjectOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [subjectOpen]);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAccountMenuOpen(false);
        accountMenuTriggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [accountMenuOpen]);

  const openProfile = () => {
    if (!user) return;
    setProfileName(user.displayName);
    setProfileSubject(user.subject);
    setProfileError(null);
    setAccountMenuOpen(false);
    setShowProfile(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    const trimmedName = profileName.trim();
    if (!trimmedName || trimmedName.length > 40) {
      setProfileError('显示名称需为 1~40 个字符');
      return;
    }
    setSavingProfile(true);
    try {
      await updateProfile(trimmedName, profileSubject);
      toast('个人资料已保存');
      setShowProfile(false);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : '保存失败，请重试');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSelectSubject = async (next: TeacherSubject) => {
    setSubjectOpen(false);
    if (!user || user.subject === next || savingSubject) return;
    setSavingSubject(true);
    try {
      await updateProfile(user.displayName, next);
      toast(next ? `已选择「${next}」学科，模板已自动匹配` : '已切换为全部学科模板');
    } catch (err) {
      toast(err instanceof Error ? err.message : '学科保存失败', 'error');
    } finally {
      setSavingSubject(false);
    }
  };

  const openChangePwd = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPwdError(null);
    setShowChangePwd(true);
  };

  const handleChangePwd = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError(null);
    if (newPassword.length < 6) {
      setPwdError('新密码长度至少为 6 位');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdError('两次输入的新密码不一致');
      return;
    }
    setChangingPwd(true);
    try {
      await apiJson('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      await refreshUser();
      toast('密码已修改成功');
      setShowChangePwd(false);
    } catch (err) {
      setPwdError(err instanceof Error ? err.message : '修改密码失败');
    } finally {
      setChangingPwd(false);
    }
  };

  const openLedger = async () => {
    setShowLedger(true);
    setLoadingLedger(true);
    try {
      const data = await apiJson<{ items: CreditLedgerItem[] }>('/api/auth/ledger');
      setLedger(data.items);
    } catch {
      setLedger([]);
    } finally {
      setLoadingLedger(false);
    }
  };

  const links = user
    ? [
        { to: '/', label: '创作', Icon: Sparkles, active: path === '/' || path.startsWith('/game/') },
        { to: '/market', label: '游戏市场', Icon: LayoutGrid, active: path === '/market' },
        { to: '/games', label: '我的游戏', Icon: FolderOpen, active: path === '/games' },
        { to: '/code', label: '输码上课', Icon: MonitorPlay, active: path === '/code' },
        ...(user.role === 'admin'
          ? [{ to: '/admin', label: '管理后台', Icon: Settings, active: path === '/admin' }]
          : []),
      ]
    : [];

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line bg-white/90 backdrop-blur">
        <div className="flex h-14 items-center gap-3 px-3 sm:px-5">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex shrink-0 items-center gap-2 rounded-lg"
            aria-label="回到创作工作台"
          >
            <BrandMark />
            <span className="hidden font-kai text-lg font-bold text-board sm:inline">课堂游戏工坊</span>
          </button>

          {user && (
            <nav className="flex min-w-0 items-center gap-0.5 overflow-x-auto sm:ml-4" aria-label="主导航">
              {links.map(({ to, label, Icon, active }) => (
                <button
                  key={to}
                  type="button"
                  onClick={() => navigate(to)}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors ${
                    active ? 'bg-brand-soft text-brand' : 'text-muted hover:bg-paper hover:text-ink'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span className={active ? '' : 'hidden md:inline'}>{label}</span>
                </button>
              ))}
            </nav>
          )}

          <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            {user ? (
              <>
                {bgJob && !isOnWorkbench && (
                  <button
                    type="button"
                    onClick={() => navigate(bgJob.gameId ? `/game/${bgJob.gameId}` : '/')}
                    className="inline-flex items-center gap-1.5 rounded-full bg-brand px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-brand-hover"
                    title={bgJob.statusMessage}
                  >
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span className="hidden sm:inline">后台生成中</span>
                  </button>
                )}

                {/* 右上角：选择任教学科，自动匹配对应模板 */}
                <div ref={subjectMenuRef} className="relative">
                  <button
                    type="button"
                    disabled={savingSubject}
                    onClick={() => setSubjectOpen((v) => !v)}
                    aria-expanded={subjectOpen}
                    title="选择任教学科，自动匹配对应游戏提示词模板"
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-semibold transition-colors ${
                      user.subject
                        ? 'border-brand/30 bg-brand-soft text-brand hover:bg-[#d8e8e0]'
                        : 'border-line-strong bg-white text-muted hover:bg-paper hover:text-ink'
                    }`}
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>{user.subject || '选择学科'}</span>
                    <ChevronDown className="h-3.5 w-3.5 opacity-70" />
                  </button>

                  {subjectOpen && (
                    <div className="absolute right-0 mt-2 w-44 overflow-hidden rounded-xl border border-line bg-white py-1.5 shadow-lg">
                      <div className="px-3 py-1 text-[11px] font-semibold text-faint">
                        选择学科 · 自动匹配模板
                      </div>
                      {TEACHER_SUBJECTS.map((opt) => {
                        const selected = (user.subject || '') === opt.value;
                        return (
                          <button
                            key={opt.label}
                            type="button"
                            onClick={() => void handleSelectSubject(opt.value)}
                            className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm transition-colors ${
                              selected
                                ? 'bg-brand-soft/70 font-semibold text-brand'
                                : 'text-ink hover:bg-paper'
                            }`}
                          >
                            <span>{opt.label}</span>
                            {selected && <Check className="h-4 w-4 text-brand" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={openLedger}
                  title="查看精确积分与 Token 明细"
                  className="inline-flex items-center gap-1.5 rounded-full bg-chalk-soft px-3 py-1 text-sm font-semibold text-chalk-ink tabular-nums transition-colors hover:bg-[#f8e6b5]"
                >
                  <Coins className="h-4 w-4" />
                  {Number(user.credits).toFixed(2)}
                  <span className="hidden sm:inline">积分</span>
                </button>

                <div ref={accountMenuRef} className="relative">
                  <button
                    ref={accountMenuTriggerRef}
                    type="button"
                    onClick={() => setAccountMenuOpen((open) => !open)}
                    aria-label={`账号菜单，${user.displayName}`}
                    aria-expanded={accountMenuOpen}
                    aria-controls="account-actions"
                    className="inline-flex max-w-[180px] items-center gap-2 rounded-full border border-line px-2 py-1 text-sm font-medium text-ink hover:bg-paper"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-bold text-brand">
                      {Array.from(user.displayName)[0]?.toUpperCase() ?? '师'}
                    </span>
                    <span className="hidden truncate sm:inline">{user.displayName}</span>
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-faint" />
                  </button>
                  {accountMenuOpen && (
                    <div id="account-actions" className="absolute right-0 mt-2 w-56 overflow-hidden rounded-xl border border-line bg-white py-1 shadow-lg">
                      <div className="border-b border-line px-3 py-2">
                        <div className="truncate text-sm font-semibold text-ink">{user.displayName}</div>
                        <div className="truncate text-xs text-faint">登录名：{user.username}</div>
                      </div>
                      <button type="button" onClick={openProfile} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-paper">
                        <UserRound className="h-4 w-4 text-muted" />个人资料
                      </button>
                      <button type="button" onClick={() => { setAccountMenuOpen(false); openChangePwd(); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-paper">
                        <KeyRound className="h-4 w-4 text-muted" />修改密码
                      </button>
                      <button type="button" onClick={() => { setAccountMenuOpen(false); void openLedger(); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-paper">
                        <Coins className="h-4 w-4 text-muted" />积分明细
                      </button>
                      <button type="button" onClick={async () => { setAccountMenuOpen(false); await logout(); navigate('/login'); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-redink hover:bg-redink-soft">
                        <LogOut className="h-4 w-4" />退出登录
                      </button>
                    </div>
                  )}
                </div>
              </>
            ) : (
              path !== '/code' && (
                <button type="button" onClick={() => navigate('/code')} className="btn btn-secondary btn-sm">
                  <MonitorPlay className="h-4 w-4 text-brand" />
                  输入课堂码
                </button>
              )
            )}
          </div>
        </div>
      </header>

      {showLedger && (
        <Modal
          title="积分明细"
          description="按实际用量扣积分。改题、自动修复、导出和上课播放都不扣积分。"
          onClose={() => setShowLedger(false)}
          size="lg"
        >
          {loadingLedger ? (
            <div className="py-14 text-center text-sm text-faint">正在加载</div>
          ) : ledger.length === 0 ? (
            <div className="py-14 text-center text-sm text-faint">还没有积分记录</div>
          ) : (
            <ul className="divide-y divide-line">
              {ledger.map((item) => {
                const cacheWrite = item.cacheWriteTokens ?? 0;
                const uncached = Math.max(0, item.promptTokens - item.cachedTokens - cacheWrite);
                const hitRate =
                  item.promptTokens > 0
                    ? Math.round((item.cachedTokens / item.promptTokens) * 100)
                    : 0;
                const reasoning = item.reasoningTokens ?? 0;
                const hasTok = item.promptTokens + item.completionTokens > 0;
                return (
                  <li key={item.id} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-ink">{item.remark || item.actionType}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-faint">
                        <span>{item.createdAt}</span>
                        {item.modelName && <span className="font-mono text-[11px]">{item.modelName}</span>}
                        {hasTok && (
                          <span>
                            未命中输入 {uncached.toLocaleString()} · 缓存命中 {item.cachedTokens.toLocaleString()} ({hitRate}%)
                            {cacheWrite > 0 ? ` · 缓存写 ${cacheWrite.toLocaleString()}` : ''}
                            {' · '}输出 {item.completionTokens.toLocaleString()}
                            {reasoning > 0 ? `（含思考 ${reasoning.toLocaleString()}）` : ''}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <div
                        className={`font-bold ${
                          item.deltaCredits > 0
                            ? 'text-brand'
                            : item.deltaCredits < 0
                              ? 'text-redink'
                              : 'text-faint'
                        }`}
                      >
                        {item.deltaCredits > 0
                          ? `+${item.deltaCredits.toFixed(2)}`
                          : item.deltaCredits.toFixed(2)}
                      </div>
                      <div className="text-xs text-faint">余额 {item.balanceAfter.toFixed(2)}</div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Modal>
      )}

      {user && showProfile && (
        <Modal
          title="个人资料"
          description={`登录用户名：${user.username}（不可修改）`}
          onClose={() => !savingProfile && setShowProfile(false)}
          size="sm"
          dismissible={!savingProfile}
        >
          <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4 p-5">
            <div>
              <label htmlFor="profile-display-name" className="field-label">显示名称</label>
              <input
                id="profile-display-name"
                required
                minLength={1}
                maxLength={40}
                autoComplete="name"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className="input"
                autoFocus
              />
              <p className="mt-1 text-xs text-faint">名称会显示在导航栏和账号列表中</p>
            </div>
            <fieldset>
              <legend className="field-label">任教学科</legend>
              <div className="flex flex-wrap gap-2">
                {TEACHER_SUBJECTS.map((option) => (
                  <button
                    key={option.value || 'all'}
                    type="button"
                    aria-pressed={profileSubject === option.value}
                    onClick={() => setProfileSubject(option.value)}
                    className={`rounded-full border px-3 py-1.5 text-sm ${profileSubject === option.value ? 'border-brand bg-brand text-white' : 'border-line text-muted hover:bg-paper'}`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </fieldset>
            {profileError && <p role="alert" className="text-sm text-redink">{profileError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowProfile(false)} className="btn btn-secondary" disabled={savingProfile}>取消</button>
              <button type="submit" className="btn btn-primary" disabled={savingProfile}>{savingProfile ? '保存中…' : '保存资料'}</button>
            </div>
          </form>
        </Modal>
      )}

      {user && showChangePwd && (
        <Modal
          title={user.mustChangePassword ? '请先设置新密码' : '修改登录密码'}
          description={user.mustChangePassword ? '当前账号使用管理员设置的临时密码。为了保护账号安全，请先设置自己的新密码再继续使用。' : `账号：${user.displayName}（${user.username}）`}
          onClose={() => !user.mustChangePassword && setShowChangePwd(false)}
          size="sm"
          dismissible={!changingPwd && !user.mustChangePassword}
        >
          <form onSubmit={(e) => void handleChangePwd(e)} className="space-y-4 p-5">
            <div>
              <label htmlFor="chpwd-current" className="field-label">
                {user?.mustChangePassword ? '临时密码' : '当前密码'}
              </label>
              <input
                id="chpwd-current"
                type="password"
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="input"
                autoFocus
              />
            </div>
            <div>
              <label htmlFor="chpwd-new" className="field-label">
                新密码（至少 6 位）
              </label>
              <input
                id="chpwd-new"
                type="password"
                required
                minLength={6}
                maxLength={64}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="input"
              />
            </div>
            <div>
              <label htmlFor="chpwd-confirm" className="field-label">
                确认新密码
              </label>
              <input
                id="chpwd-confirm"
                type="password"
                required
                minLength={6}
                maxLength={64}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="input"
              />
            </div>
            {pwdError && (
              <div className="rounded-xl bg-redink-soft px-3 py-2 text-xs font-medium text-redink">
                {pwdError}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-1">
              {user.mustChangePassword ? (
                <button
                  type="button"
                  disabled={changingPwd}
                  onClick={async () => {
                    setShowChangePwd(false);
                    await logout();
                    navigate('/login');
                  }}
                  className="btn btn-secondary"
                >
                  退出登录
                </button>
              ) : (
                <button
                  type="button"
                  disabled={changingPwd}
                  onClick={() => setShowChangePwd(false)}
                  className="btn btn-secondary"
                >
                  取消
                </button>
              )}
              <button type="submit" disabled={changingPwd} className="btn btn-primary">
                {changingPwd ? '保存中…' : user.mustChangePassword ? '设置并继续' : '确认修改'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
