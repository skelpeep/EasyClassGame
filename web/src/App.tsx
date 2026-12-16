import { useCallback, useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Navbar } from './components/Navbar';
import { BrandMark } from './components/ui/Brand';
import { ToastProvider } from './components/ui/Toast';
import { AdminPage } from './pages/AdminPage';
import { CodePlayPage } from './pages/CodePlayPage';
import { LoginPage } from './pages/LoginPage';
import { MarketPage, type SelectedTemplateLaunch } from './pages/MarketPage';
import { MyGamesPage } from './pages/MyGamesPage';
import { WorkbenchPage } from './pages/WorkbenchPage';

function AppRoutes() {
  const { user, loading } = useAuth();
  const [path, setPath] = useState(() => window.location.pathname);
  const [templateLaunch, setTemplateLaunch] = useState<SelectedTemplateLaunch | null>(null);

  const navigate = useCallback((to: string) => {
    if (to !== window.location.pathname) {
      window.history.pushState(null, '', to);
    }
    setPath(to);
  }, []);

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  if (loading) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-3 text-sm text-muted">
        <BrandMark className="h-10 w-10 animate-pulse" />
        正在打开工作台
      </div>
    );
  }

  // 免登录的白板课堂码入口
  if (path === '/code') {
    return (
      <>
        <Navbar path={path} navigate={navigate} />
        <CodePlayPage navigate={navigate} />
      </>
    );
  }

  if (!user) {
    return (
      <>
        <Navbar path="/login" navigate={navigate} />
        <LoginPage navigate={navigate} />
      </>
    );
  }

  if (user.mustChangePassword) {
    return (
      <div className="min-h-screen">
        <Navbar path={path} navigate={navigate} />
        <main className="mx-auto flex max-w-md flex-col items-center justify-center px-6 py-20 text-center text-sm text-muted">
          <BrandMark className="mb-3 h-10 w-10" />
          请先在弹窗中设置您的新密码，完成后将自动进入工作台。
        </main>
      </div>
    );
  }

  const gameMatch = path.match(/^\/game\/([^/]+)$/);

  return (
    <div className="min-h-screen">
      <Navbar path={path} navigate={navigate} />
      {path === '/market' ? (
        <MarketPage
          navigate={navigate}
          onUseTemplate={(launch) => {
            setTemplateLaunch(launch);
            navigate('/');
          }}
        />
      ) : path === '/games' ? (
        <MyGamesPage navigate={navigate} />
      ) : path === '/admin' && user.role === 'admin' ? (
        <AdminPage />
      ) : (
        <WorkbenchPage
          initialGameId={gameMatch ? gameMatch[1] : null}
          templateLaunch={templateLaunch}
          onConsumeTemplateLaunch={() => setTemplateLaunch(null)}
          navigate={navigate}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <AppRoutes />
      </ToastProvider>
    </AuthProvider>
  );
}
