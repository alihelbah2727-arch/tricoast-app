import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { UserCheck, FileText, Users } from 'lucide-react';
import GlobalSearch from '@/components/GlobalSearch';

// Thin second tier under the main nav: holds global search + quick nav pills.
// Uses the same dark bg-secondary as the header so GlobalSearch's input styling stays intact.
const QUICK_LINKS = [
  { path: '/leads', label: 'Leads', icon: UserCheck, roles: ['admin', 'sales_manager', 'data_admin', 'user'] },
  { path: '/quotes', label: 'Quotes', icon: FileText, roles: ['admin', 'sales_manager', 'data_admin', 'finance', 'scheduling', 'sales'] },
  { path: '/customers', label: 'Customers', icon: Users, roles: ['admin', 'sales_manager', 'data_admin', 'user', 'finance', 'scheduling'] },
];

export default function SearchSubBar({ userRole }) {
  const navigate = useNavigate();
  const location = useLocation();

  const links = QUICK_LINKS.filter(l =>
    l.roles.includes(userRole) ||
    (userRole === 'user' && l.roles.includes('sales')) ||
    (userRole === 'subcontractor' && false)
  );

  return (
    <div className="print-hide hidden md:flex fixed top-14 left-0 right-0 z-30 h-10 items-center px-4 gap-4 bg-secondary border-t border-white/10">
      <GlobalSearch />
      <div className="flex items-center gap-1.5">
        {links.map(link => {
          const active = location.pathname === link.path;
          const Icon = link.icon;
          return (
            <button
              key={link.path}
              onClick={() => navigate(link.path)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-all ${
                active
                  ? 'bg-primary/15 text-primary'
                  : 'text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-foreground'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              {link.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}