import { Link, useLocation } from 'react-router-dom';
import {
  Activity,
  BrainCircuit,
  LayoutDashboard,
  ShieldAlert,
  Waves,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { UserRole } from '../types';

interface NavbarProps {
  role: UserRole;
  onRoleChange: (role: UserRole) => void;
  backendConnected: boolean;
  activeAlertCount: number;
}

export function Navbar({
  role,
  onRoleChange,
  backendConnected,
  activeAlertCount,
}: NavbarProps) {
  const location = useLocation();

  const navItems = [
    { path: '/', label: 'Overview', icon: Waves },
    { path: '/dashboard', label: 'Command Centre', icon: LayoutDashboard },
    { path: '/downstream', label: 'AI & Downstream', icon: BrainCircuit },
    { path: '/authority', label: 'Authority & Data', icon: ShieldAlert },
  ];

  return (
    <header className="sticky top-0 z-50 border-b border-cyan-500/15 bg-[#030712]/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link to="/" className="flex items-center gap-3 group">
          <div className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400/20 to-blue-600/30 border border-cyan-400/40 cyan-glow">
            <Activity className="h-5 w-5 text-cyan-300 transition-transform group-hover:scale-110" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-bold tracking-wider text-white">
                RIVERGUARD <span className="text-cyan-400">AI</span>
              </span>
              <span className="hidden sm:inline-flex rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-cyan-300">
                DEMO PROTOTYPE
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Predict Pollution. Protect Communities.
            </p>
          </div>
        </Link>

        <nav className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900/60 p-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`relative flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition-all sm:text-sm ${
                  active
                    ? 'bg-gradient-to-r from-cyan-500/25 to-blue-600/25 text-cyan-200 border border-cyan-400/30 shadow-sm'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
                {item.path === '/authority' && activeAlertCount > 0 && (
                  <span className="ml-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                    {activeAlertCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-3">
          <div
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
              backendConnected
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-rose-500/40 bg-rose-500/15 text-rose-300'
            }`}
          >
            {backendConnected ? (
              <>
                <Wifi className="h-3.5 w-3.5" />
                <span className="hidden md:inline">API Online</span>
              </>
            ) : (
              <>
                <WifiOff className="h-3.5 w-3.5" />
                <span>API Offline</span>
              </>
            )}
          </div>

          <select
            aria-label="Demo Role Switcher"
            value={role}
            onChange={(e) => onRoleChange(e.target.value as UserRole)}
            className="rounded-lg border border-slate-700 bg-slate-900/90 px-2.5 py-1.5 text-xs font-medium text-slate-200 focus:border-cyan-400 focus:outline-none"
          >
            <option value="Administrator">Role: Administrator</option>
            <option value="Monitoring Officer">Role: Monitoring Officer</option>
            <option value="Public Viewer">Role: Public Viewer</option>
          </select>
        </div>
      </div>
    </header>
  );
}
