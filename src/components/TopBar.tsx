import { LocateFixed, LogIn, User as UserIcon } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export type ActiveTab =
  | 'monitor'
  | 'map'
  | '3d'
  | 'voice'
  | 'prompt-lab'
  | 'workspace'
  | 'reference';

interface TopBarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  stationName?: string;
  onLocateMe: () => void;
  isLocating: boolean;
}

const TAB_TITLES: Record<ActiveTab, string> = {
  monitor: 'Live Environmental Monitor',
  map: 'Clean-Air Maps & Routes',
  '3d': '3D Atmospheric Plume',
  voice: 'Live Voice & Grounded Search',
  'prompt-lab': 'Challenge 6 Prompt Lab',
  workspace: 'Saved Stations & Logs',
  reference: 'EPA AQI & Pollutant Guide',
};

export function TopBar({
  activeTab,
  onTabChange,
  stationName,
  onLocateMe,
  isLocating,
}: TopBarProps) {
  const { user, isSigningIn, signInWithGoogle } = useAuth();

  const navItems: Array<{ id: ActiveTab; label: string }> = [
    { id: 'monitor', label: 'Live Monitor' },
    { id: 'map', label: 'Maps & Routes' },
    { id: '3d', label: '3D Plume' },
    { id: 'voice', label: 'Voice & Search' },
    { id: 'prompt-lab', label: 'Prompt Lab' },
    { id: 'workspace', label: 'Saved & Logs' },
    { id: 'reference', label: 'AQI Guide' },
  ];

  return (
    <header className="sticky top-0 z-30 bg-white/85 dark:bg-[#0C101A]/85 backdrop-blur-md border-b border-slate-200/75 dark:border-white/[0.08]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
        {/* Zone 1: Brand on mobile + Breadcrumb on desktop */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onTabChange('monitor')}
            className="lg:hidden inline-flex items-center gap-2 font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 rounded-lg"
          >
            <span className="w-7 h-7 rounded-lg bg-slate-900 dark:bg-white flex items-center justify-center shrink-0">
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
                className="text-white dark:text-slate-950"
              >
                <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.8" opacity="0.35" />
                <path
                  d="M6.2 14.5C7.6 10.6 10.6 8.5 14.2 8.5C15.9 8.5 17.4 9.1 18.5 10"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <circle cx="12" cy="12" r="2.2" fill="#38bdf8" />
              </svg>
            </span>
            <span>Aura</span>
          </button>

          <div className="hidden lg:flex items-center gap-2.5 text-sm min-w-0">
            <span className="font-display font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
              {TAB_TITLES[activeTab]}
            </span>
            {stationName && (
              <>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">/</span>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400 truncate max-w-xs">
                  {stationName}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Zone 2: Mobile/Tablet horizontal navigation */}
        <nav
          aria-label="Mobile navigation"
          className="flex lg:hidden items-center gap-4 overflow-x-auto"
        >
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onTabChange(item.id)}
                className={`relative py-2 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? 'text-slate-900 dark:text-white'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[1px] h-0.5 bg-slate-900 dark:bg-sky-400 rounded-full"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onLocateMe}
            disabled={isLocating}
            className="hidden lg:inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 disabled:opacity-60 rounded-xl transition-all shadow-xs whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2"
          >
            <LocateFixed className={`w-3.5 h-3.5 ${isLocating ? 'animate-spin' : ''}`} />
            <span>{isLocating ? 'Locating...' : 'Use My Location'}</span>
          </button>

          <div className="lg:hidden">
            {user ? (
              <button
                type="button"
                onClick={() => onTabChange('workspace')}
                className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 hover:bg-slate-200 dark:bg-[#121723] dark:hover:bg-white/[0.08] border border-slate-200/80 dark:border-white/[0.08] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName ?? 'Profile'}
                    referrerPolicy="no-referrer"
                    className="w-5 h-5 rounded-full object-cover"
                  />
                ) : (
                  <UserIcon className="w-3.5 h-3.5 text-sky-600" />
                )}
                <span>{user.displayName?.split(' ')[0] || 'Account'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                disabled={isSigningIn}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{isSigningIn ? 'Signing In...' : 'Sign In'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
