import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { User } from 'lucide-react';

/**
 * Lets a logged-in subcontractor assign one of their installers to a specific service line item.
 * Looks up the Subcontractor record by matching either the company name or contact email
 * against the logged-in user's full_name / email.
 */
export default function InstallerAssignPicker({ serviceLineItemId, currentAssigneeName, userFullName, userEmail, onAssigned }) {
  const [saving, setSaving] = useState(false);

  const { data: subcontractor } = useQuery({
    queryKey: ['subcontractor-for-user', userEmail, userFullName],
    queryFn: async () => {
      // Try to find subcontractor by matching installer email or company name
      const all = await base44.entities.Subcontractor.list('name', 500);
      // First try: company name matches user full_name
      let found = all.find(s => s.name === userFullName);
      if (!found && userEmail) {
        // Second try: any installer in the company has this email
        found = all.find(s =>
          s.installer_email === userEmail ||
          (s.installers || []).some(i => i.email === userEmail) ||
          (s.contacts || []).some(c => c.email === userEmail)
        );
      }
      return found || null;
    },
    enabled: !!(userFullName || userEmail),
    staleTime: 5 * 60 * 1000,
  });

  const installers = subcontractor?.installers || [];

  const handleChange = async (installerName) => {
    setSaving(true);
    try {
      await base44.entities.ServiceLineItem.update(serviceLineItemId, {
        assigned_contractor_name: installerName,
      });
      toast.success(`Assigned to ${installerName}`);
      if (onAssigned) onAssigned(installerName);
    } catch {
      toast.error('Failed to assign installer');
    } finally {
      setSaving(false);
    }
  };

  if (installers.length === 0) return null;

  return (
    <div className="flex items-center gap-2 mt-2">
      <User className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
      <Select
        value={currentAssigneeName || ''}
        onValueChange={handleChange}
        disabled={saving}
      >
        <SelectTrigger className="h-7 text-xs w-52">
          <SelectValue placeholder="Assign installer..." />
        </SelectTrigger>
        <SelectContent>
          {installers.map((inst, i) => (
            <SelectItem key={i} value={inst.name} className="text-xs">
              {inst.name}{inst.trade ? ` · ${inst.trade}` : ''}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {saving && <span className="text-xs text-muted-foreground">Saving...</span>}
    </div>
  );
}