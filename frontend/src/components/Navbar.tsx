import { Link, useLocation } from 'react-router-dom';
import {
  Activity,
  BrainCircuit,
  LayoutDashboard,
  ShieldAlert,
  Waves,
} from 'lucide-react';
import type { AuthUser } from '../types';

interface NavbarProps {
  accounts: AuthUser[];
  currentUser: AuthUser | null;
  onAccountChange: (userId: string) => void;
  backendConnected: boolean;
  isStaticDemo?: boolean;
  activeAlertCount: number;
}

export function Navbar({
  accounts,
  currentUser,
  onAccountChange,
  backendConnected,
  isStaticDemo = false,
  activeAlertCount,
}: NavbarProps) {
  const location = useLocation();

  const navItems = [
    { path: '/', label: 'Overview', icon: Waves },
    { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { path: '/downstream', label: 'Downstream AI', icon: BrainCircuit },
    { path: '/authority', label: 'Authority', icon: ShieldAlert },
  ];

  return (
    <header className="sticky top-0 z-50 border-b border-slate-800/80 bg-[#060b16]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/10 border border-cyan-500/25">
            <Activity className="h-4 w-4 text-cyan-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-sm font-semibold tracking-wide text-white">
              RiverGuard <span className="text-cyan-400">AI</span>
            </span>
            <span className="hidden sm:inline text-[11px] text-slate-500">
              Demo Prototype
            </span>
          </div>
        </Link>

        <nav className="flex items-center gap-1 rounded-lg bg-slate-900/70 p-1 border border-slate-800/80">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              item.path === '/'
                ? location.pathname === '/' || location.pathname === '/overview'
                : location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-slate-800 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
                {item.path === '/authority' && activeAlertCount > 0 && (
                  <span className="ml-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-500/90 px-1 text-[10px] font-semibold text-white">
                    {activeAlertCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-3">
          <div
            className="flex items-center gap-1.5 text-xs text-slate-400"
            title={
              backendConnected
                ? 'Backend API Connected'
                : isStaticDemo
                ? 'Static Demo Mode (Backend not connected)'
                : 'Backend API Offline'
            }
          >
            <span
              className={`h-2 w-2 rounded-full ${
                backendConnected
                  ? 'bg-emerald-400'
                  : isStaticDemo
                  ? 'bg-amber-400'
                  : 'bg-red-500'
              }`}
            />
            <span className="hidden md:inline">
              {backendConnected
                ? 'System Online'
                : isStaticDemo
                ? 'Demo Mode'
                : 'Offline'}
            </span>
          </div>

          <select
            aria-label="Authenticated Demo Account Switcher"
            value={currentUser?.id || 'viewer-1'}
            onChange={(e) => onAccountChange(e.target.value)}
            className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 focus:border-cyan-500/50 focus:outline-none"
          >
            {accounts.length > 0 ? (
              accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.display_name} ({acc.role.replace('_', ' ')})
                </option>
              ))
            ) : (
              <option value="viewer-1">Public Viewer (read-only)</option>
            )}
          </select>
        </div>
      </div>
    </header>
  );
}
