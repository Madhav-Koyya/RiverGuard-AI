import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { Navbar } from './components/Navbar';
import { LandingPage } from './pages/LandingPage';
import { DashboardPage } from './pages/DashboardPage';
import { DownstreamAIPage } from './pages/DownstreamAIPage';
import { AuthorityPage } from './pages/AuthorityPage';
import { api, IS_API_CONFIGURED, setAuthToken } from './services/api';
import type { AuthUser } from './types';

export function App() {
  const [accounts, setAccounts] = useState<AuthUser[]>([]);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [backendConnected, setBackendConnected] = useState(false);
  const [activeAlertCount, setActiveAlertCount] = useState(0);

  const switchAccount = useCallback(async (userId: string) => {
    if (!IS_API_CONFIGURED) return;
    try {
      const session = await api.createSession(userId);
      setAuthToken(session.token);
      setCurrentUser(session.user);
    } catch {
      setAuthToken(null);
      setCurrentUser(null);
    }
  }, []);

  const checkStatus = useCallback(async () => {
    if (!IS_API_CONFIGURED) {
      setBackendConnected(false);
      return;
    }
    try {
      await api.health();
      setBackendConnected(true);
      const alerts = await api.getAlerts();
      setActiveAlertCount(alerts.filter((a) => a.status !== 'Resolved').length);
    } catch {
      setBackendConnected(false);
    }
  }, []);

  useEffect(() => {
    if (!IS_API_CONFIGURED) return;
    api
      .getAccounts()
      .then((list) => {
        setAccounts(list);
        if (!currentUser && list.length > 0) {
          const defaultAcc = list.find((u) => u.id === 'viewer-1') || list[0];
          switchAccount(defaultAcc.id);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    checkStatus();
    const id = setInterval(checkStatus, 10000);
    return () => clearInterval(id);
  }, [checkStatus]);

  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <div className="min-h-screen bg-[#060b16] text-slate-100 flex flex-col">
          <Navbar
            accounts={accounts}
            currentUser={currentUser}
            onAccountChange={switchAccount}
            backendConnected={backendConnected}
            activeAlertCount={activeAlertCount}
          />
          {!IS_API_CONFIGURED && (
            <div className="border-b border-amber-500/30 bg-amber-950/35 px-4 py-2 text-center text-xs text-amber-200">
              Static Frontend Deployment (GitHub Pages): FastAPI backend is not attached. Live sensor simulation,
              ML anomaly/risk models, database persistence, CSV uploads, PDF reports, and server-side RBAC
              require hosting the backend and setting <code className="font-mono text-amber-100">VITE_API_BASE_URL</code>.
            </div>
          )}
          <main className="flex-1">
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route
                path="/dashboard"
                element={<DashboardPage onDataRefresh={checkStatus} />}
              />
              <Route path="/downstream" element={<DownstreamAIPage />} />
              <Route
                path="/authority"
                element={
                  <AuthorityPage
                    currentUser={currentUser}
                    onAccountsRefresh={() => api.getAccounts().then(setAccounts).catch(() => {})}
                    onDataRefresh={checkStatus}
                  />
                }
              />
            </Routes>
          </main>
        </div>
      </BrowserRouter>
    </MotionConfig>
  );
}

export default App;
