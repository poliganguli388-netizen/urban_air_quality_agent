import {
  Activity,
  BookOpen,
  Box,
  Database,
  LogIn,
  MapPin,
  Mic,
  Moon,
  Sliders,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { ActiveTab } from './TopBar';

interface WorkspaceSidebarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

const NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  icon: typeof Activity;
  accent: string;
}> = [
  { id: 'monitor', label: 'Live Monitor', icon: Activity, accent: 'text-emerald-400 dark:text-emerald-600' },
  { id: 'map', label: 'Maps & Routes', icon: MapPin, accent: 'text-sky-400 dark:text-sky-600' },
  { id: '3d', label: '3D Plume', icon: Box, accent: 'text-cyan-400 dark:text-cyan-600' },
  { id: 'voice', label: 'Voice & Search', icon: Mic, accent: 'text-violet-400 dark:text-violet-600' },
  { id: 'prompt-lab', label: 'Prompt Lab', icon: Sliders, accent: 'text-amber-400 dark:text-amber-600' },
  { id: 'workspace', label: 'Saved & Logs', icon: Database, accent: 'text-teal-400 dark:text-teal-600' },
  { id: 'reference', label: 'AQI Guide', icon: BookOpen, accent: 'text-indigo-400 dark:text-indigo-600' },
];

export function WorkspaceSidebar({
  activeTab,
  onTabChange,
  isDark,
  onToggleTheme,
}: WorkspaceSidebarProps) {
  const { user, isSigningIn, signInWithGoogle } = useAuth();

  return (
    <aside
      aria-label="Workspace navigation"
      className="hidden lg:flex lg:flex-col lg:w-64 shrink-0 bg-white dark:bg-[#121723] border-r border-slate-200/75 dark:border-white/[0.08] sticky top-0 h-screen"
    >
      {/* Brand Header */}
      <div className="h-16 px-5 flex items-center border-b border-slate-200/75 dark:border-white/[0.08]">
        <button
          type="button"
          onClick={() => onTabChange('monitor')}
          className="group inline-flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 rounded-lg"
        >
          <span className="relative w-8 h-8 rounded-xl bg-gradient-to-br from-sky-500 via-cyan-500 to-emerald-500 flex items-center justify-center shadow-sm shrink-0 overflow-hidden transition-transform duration-300 group-hover:scale-105">
            <svg
              width="19"
              height="19"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="text-white"
            >
              <circle
                cx="12"
                cy="12"
                r="8.5"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeDasharray="4 3"
                className="origin-center animate-aura-orbit"
              />
              <path
                d="M6.4 14.5C7.8 10.6 10.7 8.5 14.2 8.5C15.9 8.5 17.4 9.1 18.5 10"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
              />
              <circle cx="12" cy="12" r="2.2" fill="#ffffff" />
            </svg>
          </span>
          <span className="font-display text-lg font-bold tracking-tight bg-gradient-to-r from-slate-900 via-slate-800 to-sky-700 dark:from-white dark:via-sky-100 dark:to-cyan-300 bg-clip-text text-transparent">
            Aura
          </span>
        </button>
      </div>

      {/* Primary Workspace Navigation */}
      <nav className="flex-1 px-3.5 py-5 space-y-1.5 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onTabChange(item.id)}
              className={`group w-full flex items-center gap-3 px-3.5 py-2.5 text-[13px] font-semibold rounded-xl transition-all duration-200 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 ${
                isActive
                  ? 'bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white dark:from-sky-400 dark:via-cyan-400 dark:to-emerald-400 dark:text-slate-950 shadow-md shadow-slate-900/10 dark:shadow-cyan-500/15'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 transition-transform duration-200 group-hover:scale-110 ${
                  isActive
                    ? item.accent
                    : 'text-slate-400 dark:text-slate-500 group-hover:text-sky-600 dark:group-hover:text-sky-400'
                }`}
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Bottom Appearance Switch & Account Controls */}
      <div className="p-3.5 border-t border-slate-200/75 dark:border-white/[0.08] space-y-2.5">
        <div
          role="group"
          aria-label="Color theme"
          className="grid grid-cols-2 gap-1 p-1 bg-slate-100/90 dark:bg-[#0B0F18] border border-slate-200/70 dark:border-white/[0.07] rounded-xl"
        >
          <button
            type="button"
            aria-pressed={!isDark}
            onClick={() => {
              if (isDark) onToggleTheme();
            }}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
              !isDark
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sun className="w-3.5 h-3.5 text-amber-500" />
            <span>Light</span>
          </button>
          <button
            type="button"
            aria-pressed={isDark}
            onClick={() => {
              if (!isDark) onToggleTheme();
            }}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
              isDark
                ? 'bg-slate-800 text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Moon className="w-3.5 h-3.5 text-sky-400" />
            <span>Dark</span>
          </button>
        </div>

        {user ? (
          <button
            type="button"
            onClick={() => onTabChange('workspace')}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100 bg-slate-50/90 dark:bg-[#0B0F18] hover:bg-slate-100 dark:hover:bg-white/[0.06] border border-slate-200/75 dark:border-white/[0.08] rounded-xl transition-colors cursor-pointer"
          >
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName ?? 'Account'}
                referrerPolicy="no-referrer"
                className="w-6 h-6 rounded-full object-cover shrink-0 ring-2 ring-sky-500/30"
              />
            ) : (
              <UserIcon className="w-4 h-4 text-sky-600 shrink-0" />
            )}
            <div className="min-w-0 text-left">
              <span className="block truncate">{user.displayName || 'Resident'}</span>
              {user.email && (
                <span className="block truncate text-[10px] font-normal text-slate-500 dark:text-slate-400">
                  {user.email}
                </span>
              )}
            </div>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            disabled={isSigningIn}
            className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold text-white bg-gradient-to-r from-sky-600 to-cyan-600 hover:from-sky-500 hover:to-cyan-500 disabled:opacity-60 rounded-xl transition-all cursor-pointer shadow-sm shadow-sky-600/20"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>{isSigningIn ? 'Signing In...' : 'Sign In with Google'}</span>
          </button>
        )}
      </div>
    </aside>
  );
}
