import React from 'react';
import SchedulingTreeHub from '@/components/scheduling/tree/SchedulingTreeHub';
import AfsAlertPanel from '@/components/notifications/AfsAlertPanel';

export default function SchedulingDashboard() {
  return (
    <div className="space-y-6">
      <SchedulingTreeHub />
      <AfsAlertPanel />
    </div>
  );
}