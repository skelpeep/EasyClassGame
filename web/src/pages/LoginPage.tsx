import { useEffect, useState } from 'react';
import { Gift, MonitorPlay } from 'lucide-react';
import { BrandMark } from '../components/ui/Brand';
import { TEACHER_SUBJECTS, type TeacherSubject, type UserInfo } from '@teacher-gen/shared';
import { useAuth } from '../context/AuthContext';
import { apiJson } from '../lib/api';

interface LoginPageProps {
  navigate: (to: string) => void;
}

export function LoginPage({ navigate }: LoginPageProps) {
  const { setUser } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [subject, setSubject] = useState<TeacherSubject>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pubInfo, setPubInfo] = useState({
    allowRegistration: true,
    initialRegisterCredits: 100,
    requireInviteCode: false,
  });

  useEffect(() => {
    apiJson<{
      allowRegistration: boolean;
      initialRegisterCredits: number;
      requireInviteCode?: boolean;
    }>('/api/auth/public-info')
      .then((res) =>
        setPubInfo({
          allowRegistration: res.allowRegistration,
          initialRegisterCredits: res.initialRegisterCredits,
          requireInviteCode: Boolean(res.requireInviteCode),
        }),
      )
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const res = await apiJson<{ user: UserInfo }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(
          mode === 'register'
            ? { username, password, subject, inviteCode: inviteCode.trim() }
            : { username, password },
        ),
      });
      setUser(res.user);
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setLoading(false);
    }
  };

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setError(null);
  };

  return (
    <div className="flex min-h-[calc(100dvh-3.5rem)] items-center justify-center p-4 sm:p-6">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-3xl border border-line bg-white lg:grid-cols-[1.1fr_1fr]">
        {/* 左侧黑板：说明能做什么 */}
        <div className="board-surface relative hidden flex-col justify-between p-9 text-board-text lg:flex">
          <div>
            <p className="font-kai text-[34px] leading-tight text-white">
              说一句话，
              <br />
              做一个课堂小游戏
            </p>
            <div className="mt-8 rounded-xl border border-dashed border-board-line p-4 font-kai text-lg leading-relaxed text-chalk/90">
              “二年级数学，练表内乘法，做个双人拔河 PK，左右两边同学一起抢答。”
            </div>
          </div>
          <dl className="mt-10 grid grid-cols-3 gap-4 text-sm">
            {[
              ['上课', '白板输课堂码就能打开'],
              ['没网', '导出离线文件双击就玩'],
              ['改题', '改错字换题目不扣积分'],
            ].map(([t, d]) => (
              <div key={t}>
                <dt className="font-semibold text-white">{t}</dt>
                <dd className="mt-1 leading-relaxed text-board-text/75">{d}</dd>
              </div>
            ))}
          </dl>
        </div>

        {/* 右侧表单 */}
        <div className="p-7 sm:p-9">
          <div className="flex items-center gap-2.5 lg:hidden">
            <BrandMark className="h-9 w-9" />
            <span className="font-kai text-xl font-bold text-board">课堂游戏工坊</span>
          </div>
          <h1 className="mt-5 text-xl font-bold text-ink lg:mt-0">
            {mode === 'login' ? '登录工作台' : '注册教师账号'}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {mode === 'login' ? '登录后可以生成、修改和管理你的课堂游戏。' : '只需要用户名和密码。'}
          </p>

          {mode === 'register' && pubInfo.initialRegisterCredits > 0 && (
            <div className="mt-4 flex items-center gap-2 rounded-xl bg-chalk-soft px-3.5 py-2.5 text-[13px] font-medium text-chalk-ink">
              <Gift className="h-4 w-4 shrink-0" />
              注册送 {pubInfo.initialRegisterCredits} 积分，够做几个小游戏试试
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label className="field-label" htmlFor="login-username">用户名</label>
              <input
                id="login-username"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="例如：王老师 或 teacher01"
                className="input py-2.5"
              />
            </div>
            <div>
              <label className="field-label" htmlFor="login-password">密码</label>
              <input
                id="login-password"
                required
                type="password"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                minLength={mode === 'register' ? 6 : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? '至少 6 位' : ''}
                className="input py-2.5"
              />
            </div>

            {mode === 'register' && pubInfo.requireInviteCode && (
              <div>
                <label className="field-label" htmlFor="login-invite-code">
                  学校注册邀请码（必填）
                </label>
                <input
                  id="login-invite-code"
                  required
                  autoComplete="off"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="请输入管理员提供的邀请码"
                  className="input py-2.5 font-mono"
                />
              </div>
            )}

            {mode === 'register' && (
              <div>
                <span className="field-label">任教学科（选填，自动匹配对应游戏模板）</span>
                <div className="flex flex-wrap gap-1.5">
                  {TEACHER_SUBJECTS.map((opt) => {
                    const active = subject === opt.value;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setSubject(opt.value)}
                        className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-brand bg-brand text-white'
                            : 'border-line-strong bg-white text-muted hover:bg-paper hover:text-ink'
                        }`}
                      >
                        {opt.value === '' ? '暂不指定' : opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {error && (
              <div role="alert" className="rounded-xl bg-redink-soft px-3.5 py-2.5 text-[13px] font-medium text-redink">
                {error}
              </div>
            )}

            <button type="submit" disabled={loading} className="btn btn-primary btn-lg w-full">
              {loading ? '请稍候' : mode === 'login' ? '登录' : '注册并登录'}
            </button>
          </form>

          <p className="mt-4 text-center text-sm text-muted">
            {mode === 'login' ? (
              pubInfo.allowRegistration ? (
                <>
                  还没有账号？
                  <button type="button" onClick={() => switchMode('register')} className="font-semibold text-brand hover:underline">
                    注册
                  </button>
                </>
              ) : (
                '暂未开放注册，请联系管理员开通账号'
              )
            ) : (
              <>
                已有账号？
                <button type="button" onClick={() => switchMode('login')} className="font-semibold text-brand hover:underline">
                  登录
                </button>
              </>
            )}
          </p>

          <div className="mt-7 border-t border-line pt-5">
            <button type="button" onClick={() => navigate('/code')} className="btn btn-secondary w-full">
              <MonitorPlay className="h-4 w-4 text-brand" />
              在教室白板上？输入课堂码上课
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
