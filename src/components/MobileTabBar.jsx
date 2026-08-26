import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, FileText, Users, UserCircle } from 'lucide-react';

const TABS = [
  { path: '/', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/quotes', label: 'Quotes', icon: FileText },
  { path: '/leads', label: 'Leads', icon: Users },
  { path: '/profile', label: 'Profile', icon: UserCircle },
];

export default function MobileTabBar() {
  const location = useLocation();
  const navigate = useNavigate();

  const isActive = (path) =>
    path === '/' ? location.pathname === '/' : location.pathname.startsWith(path);

  return (
    <nav
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-secondary/95 backdrop-blur supports-[backdrop-filter]:bg-secondary/80 border-t border-sidebar-border"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="flex items-stretch justify-around h-14">
        {TABS.map((tab) => {
          const active = isActive(tab.path);
          const Icon = tab.icon;
          return (
            <button
              key={tab.path}
              onClick={() => navigate(tab.path)}
              aria-current={active ? 'page' : undefined}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                active
                  ? 'text-primary'
                  : 'text-sidebar-foreground/60 hover:text-sidebar-foreground'
              }`}
            >
              <Icon className={`w-5 h-5 ${active ? 'scale-110' : ''} transition-transform`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}