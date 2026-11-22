import React, { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, FileText, Users, UserCircle } from 'lucide-react';
import { useLanguage } from '@/lib/LanguageContext';

const TABS = [
  { path: '/', labelKey: 'nav.dashboard', icon: LayoutDashboard, match: (p) => p === '/' },
  { path: '/quotes', labelKey: 'nav.quotes', icon: FileText, match: (p) => p.startsWith('/quotes') || p.startsWith('/quote') },
  { path: '/leads', labelKey: 'nav.leads', icon: Users, match: (p) => p.startsWith('/leads') },
  { path: '/profile', labelKey: 'nav.profile', icon: UserCircle, match: (p) => p.startsWith('/profile') },
];

// Per-tab route history persisted to localStorage for native-style tab restoration.
const STORAGE_KEY = 'mobileTabStack';

function readStack() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

function writeStack(stack) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stack));
  } catch {
    /* ignore quota / private-mode errors */
  }
}

function activeTabIndex(pathname) {
  const idx = TABS.findIndex((t) => t.match(pathname));
  return idx === -1 ? -1 : idx;
}

export default function MobileTabBar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useLanguage();

  // Persist the current route under its owning tab so we can restore it later.
  useEffect(() => {
    const idx = activeTabIndex(location.pathname);
    if (idx === -1) return;
    const tab = TABS[idx];
    const stack = readStack();
    stack[tab.path] = location.pathname;
    writeStack(stack);
  }, [location.pathname]);

  const handleTabClick = (tab) => {
    const active = tab.match(location.pathname);
    if (active) {
      // Already on this tab — reset to its root path.
      navigate(tab.path);
    } else {
      // Restore the last-saved nested route for this tab, or fall back to root.
      const stack = readStack();
      navigate(stack[tab.path] || tab.path);
    }
  };

  return (
    <nav
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-secondary/95 backdrop-blur supports-[backdrop-filter]:bg-secondary/80 border-t border-sidebar-border"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)', paddingLeft: 'env(safe-area-inset-left)', paddingRight: 'env(safe-area-inset-right)' }}
    >
      <div className="flex items-stretch justify-around h-14">
        {TABS.map((tab) => {
          const active = tab.match(location.pathname);
          const Icon = tab.icon;
          return (
            <button
              key={tab.path}
              onClick={() => handleTabClick(tab)}
              aria-current={active ? 'page' : undefined}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                active
                  ? 'text-primary'
                  : 'text-sidebar-foreground/60 hover:text-sidebar-foreground'
              }`}
            >
              <Icon className={`w-5 h-5 ${active ? 'scale-110' : ''} transition-transform`} />
              <span>{t(tab.labelKey)}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}