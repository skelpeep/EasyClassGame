import { useEffect, useMemo, useState } from 'react';
import {
  Copy,
  Download,
  FileClock,
  Maximize2,
  Pencil,
  PencilLine,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import type { GameSummary } from '@teacher-gen/shared';
import { apiJson } from '../lib/api';
import { ConfirmDialog, Modal } from '../components/ui/Modal';
import { useToast } from '../components/ui/Toast';

interface MyGamesPageProps {
  navigate: (to: string) => void;
}

type StatusFilter = 'all' | 'ready' | 'draft';

export function MyGamesPage({ navigate }: MyGamesPageProps) {
  const toast = useToast();
  const [games, setGames] = useState<GameSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<StatusFilter>('all');

  const [toDelete, setToDelete] = useState<GameSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [renameTarget, setRenameTarget] = useState<GameSummary | null>(null);
  const [renameTitle, setRenameTitle] = useState('');
  const [renaming, setRenaming] = useState(false);

  const [cloneTarget, setCloneTarget] = useState<GameSummary | null>(null);
  const [cloneTitle, setCloneTitle] = useState('');
  const [cloning, setCloning] = useState(false);

  const fetchGames = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiJson<{ games: GameSummary[] }>('/api/games');
      setGames(res.games);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '游戏列表没有加载出来');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchGames();
  }, []);

  const readyCount = useMemo(
    () => games.filter((g) => g.currentVersionId !== null).length,
    [games],
  );
  const draftCount = games.length - readyCount;

  const visibleGames = useMemo(() => {
    if (filter === 'ready') return games.filter((g) => g.currentVersionId !== null);
    if (filter === 'draft') return games.filter((g) => g.currentVersionId === null);
    return games;
  }, [games, filter]);

  const openRename = (g: GameSummary) => {
    setRenameTarget(g);
    setRenameTitle(g.title);
  };

  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget) return;
    const nextTitle = renameTitle.trim();
    if (!nextTitle) {
      toast('请输入游戏名称', 'error');
      return;
    }
    setRenaming(true);
    try {
      const res = await apiJson<{ ok: boolean; game: GameSummary }>(
        `/api/games/${renameTarget.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ title: nextTitle }),
        },
      );
      setGames((prev) => prev.map((g) => (g.id === res.game.id ? res.game : g)));
      toast('已更新游戏名称');
      setRenameTarget(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : '重命名失败', 'error');
    } finally {
      setRenaming(false);
    }
  };

  const openClone = (g: GameSummary) => {
    setCloneTarget(g);
    setCloneTitle(`${g.title} (副本)`.slice(0, 60));
  };

  const handleClone = async (openAfter: boolean) => {
    if (!cloneTarget) return;
    const nextTitle = cloneTitle.trim() || `${cloneTarget.title} (副本)`.slice(0, 60);
    setCloning(true);
    try {
      const res = await apiJson<{ ok: boolean; game: GameSummary }>(
        `/api/games/${cloneTarget.id}/clone`,
        {
          method: 'POST',
          body: JSON.stringify({ title: nextTitle }),
        },
      );
      setGames((prev) => [res.game, ...prev]);
      setCloneTarget(null);
      if (openAfter) {
        toast(`已 0 积分复制《${res.game.title}》，可直接点「改题目」换题`);
        navigate(`/game/${res.game.id}`);
      } else {
        toast(`已 0 积分复制《${res.game.title}》到列表`);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : '复制失败，请重试', 'error');
    } finally {
      setCloning(false);
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await apiJson(`/api/games/${toDelete.id}`, { method: 'DELETE' });
      setGames((prev) => prev.filter((g) => g.id !== toDelete.id));
      toast(`已删除《${toDelete.title}》`);
      setToDelete(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : '删除失败，请重试', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-kai text-3xl text-board">我的游戏</h1>
          <p className="mt-1.5 text-sm text-muted">
            {games.length > 0
              ? `共 ${games.length} 个（成品 ${readyCount} 个${draftCount > 0 ? `，待继续草稿 ${draftCount} 个` : ''}），成品支持 0 积分复制一份换题复用。`
              : '做过的游戏会自动保存在这里。'}
          </p>
        </div>
        <button type="button" onClick={() => navigate('/')} className="btn btn-primary">
          <Plus className="h-4 w-4" />
          做一个新游戏
        </button>
      </div>

      {!loading && !loadError && draftCount > 0 && readyCount > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: '全部', count: games.length },
              { id: 'ready', label: '成品游戏', count: readyCount },
              { id: 'draft', label: '待继续草稿', count: draftCount },
            ] as const
          ).map((item) => {
            const active = filter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-brand bg-brand text-white'
                    : 'border-line bg-white text-muted hover:border-line-strong hover:text-ink'
                }`}
              >
                <span>{item.label}</span>
                <span className={active ? 'text-white/80' : 'text-faint'}>{item.count}</span>
              </button>
            );
          })}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="panel h-[228px] animate-pulse overflow-hidden">
              <div className="h-28 bg-board/15" />
            </div>
          ))}
        </div>
      ) : loadError ? (
        <div className="panel px-6 py-12 text-center">
          <p className="text-sm text-redink">{loadError}</p>
          <button type="button" onClick={() => void fetchGames()} className="btn btn-secondary mt-4">
            重新加载
          </button>
        </div>
      ) : games.length === 0 ? (
        <div className="board-surface rounded-2xl px-6 py-16 text-center">
          <p className="font-kai text-2xl text-white/90">这里还空着</p>
          <p className="mt-2 text-sm text-board-text/80">去工作台写一句话，做出第一个课堂小游戏。</p>
          <button type="button" onClick={() => navigate('/')} className="btn btn-chalk mt-6">
            去做第一个
          </button>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleGames.map((g) => {
            const isDraft = g.currentVersionId === null;
            return (
              <li
                key={g.id}
                className="panel flex flex-col overflow-hidden transition-colors hover:border-line-strong"
              >
                <div
                  className={`relative flex h-28 flex-col justify-between p-4 text-left ${
                    isDraft ? 'bg-[#364d46] text-white' : 'board-surface on-board'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => navigate(`/game/${g.id}`)}
                      className="line-clamp-2 flex-1 text-left font-kai text-xl leading-snug text-white hover:underline"
                      title={isDraft ? '打开工作台继续制作' : '打开编辑'}
                    >
                      {g.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => openRename(g)}
                      title="重命名"
                      aria-label={`重命名《${g.title}》`}
                      className="shrink-0 rounded-lg p-1.5 text-white/75 transition-colors hover:bg-white/15 hover:text-white"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    {isDraft ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-300/20 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                        <FileClock className="h-3 w-3" />
                        待继续生成 · 仅完成策划
                      </span>
                    ) : (
                      <span className="text-xs text-board-text/70">上课打开过 {g.playCount} 次</span>
                    )}
                  </div>
                </div>

                <div className="flex flex-1 flex-col justify-between gap-4 p-4">
                  <div className="flex items-center justify-between gap-2 text-[13px]">
                    {isDraft ? (
                      <span className="text-xs text-muted">尚未生成可上课页面</span>
                    ) : (
                      <span className="text-muted">
                        课堂码{' '}
                        <span className="font-bold tracking-wider text-ink tabular-nums">
                          {g.shortCode}
                        </span>
                      </span>
                    )}
                    <span className="text-xs text-faint">{g.updatedAt}</span>
                  </div>

                  {isDraft ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => navigate(`/game/${g.id}`)}
                        className="btn btn-primary btn-sm flex-1"
                      >
                        <Play className="h-3.5 w-3.5" />
                        继续制作
                      </button>
                      <button
                        type="button"
                        onClick={() => setToDelete(g)}
                        title="删除草稿"
                        aria-label={`删除《${g.title}》`}
                        className="btn btn-ghost btn-sm px-2 hover:bg-redink-soft hover:text-redink"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => navigate(`/game/${g.id}`)}
                        className="btn btn-secondary btn-sm flex-1"
                      >
                        <PencilLine className="h-3.5 w-3.5" />
                        编辑
                      </button>
                      <a
                        href={`/play/${g.shortCode}`}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-primary btn-sm flex-1"
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                        上课
                      </a>
                      <button
                        type="button"
                        onClick={() => openClone(g)}
                        title="0 积分复制一份（方便换题目复用）"
                        aria-label={`复制《${g.title}》`}
                        className="btn btn-ghost btn-sm px-2"
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                      <a
                        href={`/api/games/${g.id}/export`}
                        title="导出离线文件"
                        aria-label={`导出《${g.title}》离线文件`}
                        className="btn btn-ghost btn-sm px-2"
                      >
                        <Download className="h-4 w-4" />
                      </a>
                      <button
                        type="button"
                        onClick={() => setToDelete(g)}
                        title="删除"
                        aria-label={`删除《${g.title}》`}
                        className="btn btn-ghost btn-sm px-2 hover:bg-redink-soft hover:text-redink"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {renameTarget && (
        <Modal
          title="修改游戏名称"
          description="改名后课堂码和游戏内容保持不变。"
          onClose={() => setRenameTarget(null)}
          size="sm"
          dismissible={!renaming}
        >
          <form onSubmit={(e) => void handleRename(e)} className="space-y-4 p-5">
            <div>
              <label htmlFor="rename-game-title" className="field-label">
                新名称
              </label>
              <input
                id="rename-game-title"
                type="text"
                maxLength={60}
                value={renameTitle}
                onChange={(e) => setRenameTitle(e.target.value)}
                className="input"
                autoFocus
                required
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                disabled={renaming}
                className="btn btn-secondary"
              >
                取消
              </button>
              <button type="submit" disabled={renaming} className="btn btn-primary">
                {renaming ? '保存中...' : '保存名称'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {cloneTarget && (
        <Modal
          title="0 积分复制一份游戏"
          description="复制会生成全新的 6 位课堂码，完全不消耗积分。复制后可直接点「改题目」免费换上新课题目。"
          onClose={() => setCloneTarget(null)}
          size="sm"
          dismissible={!cloning}
        >
          <div className="space-y-4 p-5">
            <div>
              <label htmlFor="clone-game-title" className="field-label">
                新游戏名称
              </label>
              <input
                id="clone-game-title"
                type="text"
                maxLength={60}
                value={cloneTitle}
                onChange={(e) => setCloneTitle(e.target.value)}
                className="input"
                autoFocus
              />
              <p className="mt-1.5 text-xs text-faint">
                原游戏《{cloneTarget.title}》不受任何影响。
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCloneTarget(null)}
                disabled={cloning}
                className="btn btn-secondary"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void handleClone(false)}
                disabled={cloning}
                className="btn btn-secondary"
              >
                仅复制到列表
              </button>
              <button
                type="button"
                onClick={() => void handleClone(true)}
                disabled={cloning}
                className="btn btn-primary"
              >
                <Copy className="h-3.5 w-3.5" />
                {cloning ? '复制中...' : '复制并去改题'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {toDelete && (
        <ConfirmDialog
          title="删除这个游戏？"
          message={
            <>
              《{toDelete.title}》删除后无法恢复
              {toDelete.currentVersionId !== null && (
                <>
                  ，课堂码 <span className="font-semibold text-ink">{toDelete.shortCode}</span> 也会失效
                </>
              )}
              。
            </>
          }
          confirmText="删除"
          danger
          busy={deleting}
          onConfirm={() => void confirmDelete()}
          onCancel={() => setToDelete(null)}
        />
      )}
    </div>
  );
}
