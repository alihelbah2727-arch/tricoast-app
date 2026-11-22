import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Plus, Trash2, Search, ExternalLink, FolderOpen } from 'lucide-react';
import { Link } from 'react-router-dom';

const STATUS_COLORS = {
  'New': 'bg-slate-100 text-slate-700',
  'Pending': 'bg-amber-50 text-amber-700',
  'Sent': 'bg-blue-50 text-blue-700',
  'Sold': 'bg-emerald-50 text-emerald-700',
  'Sold Paid in Full': 'bg-emerald-100 text-emerald-800',
  'Merged': 'bg-purple-50 text-purple-700',
};

export default function EmployeeProjectsPanel({ employee, onUpdated }) {
  const [search, setSearch] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const queryClient = useQueryClient();

  const assignedIds = employee?.assigned_quote_ids || [];

  const { data: allQuotes = [] } = useQuery({
    queryKey: ['quotes-for-hr'],
    queryFn: () => base44.entities.Quote.filter({ is_active: true }, '-updated_date', 500),
  });

  const assignedQuotes = allQuotes.filter(q => assignedIds.includes(q.id));

  const filtered = assignedQuotes.filter(q => {
    if (!search) return true;
    const s = search.toLowerCase();
    return (
      q.customer_name?.toLowerCase().includes(s) ||
      q.quote_number?.toLowerCase().includes(s) ||
      q.renovation_type?.toLowerCase().includes(s) ||
      q.customer_address?.toLowerCase().includes(s)
    );
  });

  const unassignedQuotes = allQuotes.filter(q => !assignedIds.includes(q.id));
  const pickerFiltered = unassignedQuotes.filter(q => {
    if (!pickerSearch) return true;
    const s = pickerSearch.toLowerCase();
    return (
      q.customer_name?.toLowerCase().includes(s) ||
      q.quote_number?.toLowerCase().includes(s) ||
      q.renovation_type?.toLowerCase().includes(s)
    );
  });

  const save = async (newIds) => {
    await base44.entities.Employee.update(employee.id, { assigned_quote_ids: newIds });
    queryClient.invalidateQueries({ queryKey: ['employees'] });
    onUpdated?.();
  };

  const addProject = async (quoteId) => {
    await save([...assignedIds, quoteId]);
    setPickerOpen(false);
    setPickerSearch('');
  };

  const removeProject = async (quoteId) => {
    await save(assignedIds.filter(id => id !== quoteId));
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-muted-foreground" />
          <Input className="pl-8 h-8 text-sm" placeholder="Search assigned projects..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <Button size="sm" variant="outline" className="gap-1.5 h-8 text-xs shrink-0" onClick={() => setPickerOpen(v => !v)}>
          <Plus className="w-3.5 h-3.5" /> Assign Project
        </Button>
      </div>

      {/* Project Picker */}
      {pickerOpen && (
        <div className="border border-primary/30 rounded-xl bg-primary/5 p-3 space-y-2">
          <p className="text-xs font-semibold text-foreground">Select a project to assign:</p>
          <Input
            className="h-8 text-sm"
            placeholder="Search quotes..."
            value={pickerSearch}
            autoFocus
            onChange={e => setPickerSearch(e.target.value)}
          />
          <div className="max-h-52 overflow-y-auto space-y-1">
            {pickerFiltered.length === 0 ? (
              <p className="text-xs text-muted-foreground py-2 text-center">No unassigned projects found.</p>
            ) : pickerFiltered.slice(0, 50).map(q => (
              <button
                key={q.id}
                className="w-full text-left flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-border bg-white hover:bg-muted/40 transition-colors"
                onClick={() => addProject(q.id)}
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-foreground truncate">{q.customer_name}</p>
                  <p className="text-xs text-muted-foreground truncate">{q.quote_number} · {q.renovation_type}</p>
                </div>
                <span className={`text-xs font-medium rounded-full px-2 py-0.5 shrink-0 ${STATUS_COLORS[q.status] || 'bg-muted text-muted-foreground'}`}>{q.status}</span>
              </button>
            ))}
          </div>
          <Button variant="ghost" size="sm" className="text-xs h-7 w-full" onClick={() => setPickerOpen(false)}>Cancel</Button>
        </div>
      )}

      {/* Assigned Projects List */}
      {filtered.length === 0 && !pickerOpen ? (
        <div className="flex flex-col items-center justify-center py-8 text-center text-muted-foreground gap-2">
          <FolderOpen className="w-8 h-8 opacity-30" />
          <p className="text-sm">{assignedIds.length === 0 ? 'No projects assigned yet.' : 'No projects match your search.'}</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map(q => (
            <div key={q.id} className="flex items-center gap-3 rounded-xl border border-border bg-card p-3 hover:shadow-sm transition-shadow">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-sm font-semibold text-foreground truncate">{q.customer_name}</p>
                  <span className={`text-xs font-medium rounded-full px-2 py-0.5 ${STATUS_COLORS[q.status] || 'bg-muted text-muted-foreground'}`}>{q.status}</span>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">{q.quote_number} · {q.renovation_type}{q.customer_address ? ` · ${q.customer_address}` : ''}</p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <Link to={`/quote-preview/${q.id}`} target="_blank">
                  <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-primary">
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Button>
                </Link>
                <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => removeProject(q.id)}>
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}