import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { User } from 'lucide-react';

export default function InstallerAssignPicker({ serviceLineItemId, currentAssigneeName, subcontractorName, onAssigned }) {
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);

  // Find the subcontractor record that matches this user, then read their installers
  const { data: subcontractor } = useQuery({
    queryKey: ['subcontractor-by-name', subcontractorName],
    queryFn: async () => {
      const results = await base44.entities.Subcontractor.filter({ name: subcontractorName });
      return results[0] || null;
    },
    enabled: !!subcontractorName,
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
        <SelectTrigger className="h-7 text-xs w-48">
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
    </div>
  );
}