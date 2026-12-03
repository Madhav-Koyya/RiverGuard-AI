import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { Navbar } from './components/Navbar';
import { LandingPage } from './pages/LandingPage';
import { DashboardPage } from './pages/DashboardPage';
import { DownstreamAIPage } from './pages/DownstreamAIPage';
import { AuthorityPage } from './pages/AuthorityPage';
import { api } from './services/api';
import type { UserRole } from './types';

export function App() {
  const [role, setRole] = useState<UserRole>('Administrator');
  const [backendConnected, setBackendConnected] = useState(false);
  const [activeAlertCount, setActiveAlertCount] = useState(0);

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
    checkStatus();
    const id = setInterval(checkStatus, 10000);
    return () => clearInterval(id);
  }, [checkStatus]);

  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <div className="min-h-screen bg-[#030712] text-slate-100 flex flex-col">
          <Navbar
            role={role}
            onRoleChange={setRole}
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
                element={<AuthorityPage role={role} onDataRefresh={checkStatus} />}
              />
            </Routes>
          </main>
        </div>
      </BrowserRouter>
    </MotionConfig>
  );
}

export default App;
