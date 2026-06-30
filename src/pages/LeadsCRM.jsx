import React, { useState } from 'react';
import { UserCheck, Users } from 'lucide-react';
import Leads from './Leads';
import Customers from './Customers';

const TABS = [
  { id: 'leads', label: 'Leads', icon: UserCheck },
  { id: 'customers', label: 'Customers', icon: Users },
];

export default function LeadsCRM() {
  const [activeTab, setActiveTab] = useState('leads');

  return (
    <div>
      {/* Tab Bar */}
      <div className="flex gap-1 border-b mb-6">
        {TABS.map(tab => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors ${
                isActive
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground hover:border-muted-foreground/40'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'leads' && <Leads />}
      {activeTab === 'customers' && <Customers />}
    </div>
  );
}