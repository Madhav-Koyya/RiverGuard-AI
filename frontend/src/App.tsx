import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { Navbar } from './components/Navbar';
import { LandingPage } from './pages/LandingPage';
import { DashboardPage } from './pages/DashboardPage';
import { DownstreamAIPage } from './pages/DownstreamAIPage';
import { AuthorityPage } from './pages/AuthorityPage';
import { api, setAuthToken } from './services/api';
import type { AuthUser } from './types';

export function App() {
  const [accounts, setAccounts] = useState<AuthUser[]>([]);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [backendConnected, setBackendConnected] = useState(false);
  const [activeAlertCount, setActiveAlertCount] = useState(0);

  const switchAccount = useCallback(async (userId: string) => {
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
      <BrowserRouter>
        <div className="min-h-screen bg-[#060b16] text-slate-100 flex flex-col">
          <Navbar
            accounts={accounts}
            currentUser={currentUser}
            onAccountChange={switchAccount}
            backendConnected={backendConnected}
            activeAlertCount={activeAlertCount}
          />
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
