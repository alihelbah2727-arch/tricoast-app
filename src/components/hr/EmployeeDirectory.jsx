import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Plus, Search, Pencil, Trash2, Phone, Mail, MapPin, FolderOpen, X, FileText, ClipboardList, PowerOff, Archive, ArchiveRestore, Plane } from 'lucide-react';
import EmployeeFormDialog from './EmployeeFormDialog';
import EmployeeProjectsPanel from './EmployeeProjectsPanel';
import EmployeeDocumentsPanel from './EmployeeDocumentsPanel';
import TimeOffPanel from './TimeOffPanel';
import OnboardingTrackerPanel, { OnboardingProgressMini } from './OnboardingTrackerPanel';
import { isActiveLeave, formatDateRange, LEAVE_TYPE_COLORS } from '@/lib/timeOffUtils';
import { escapeRegex } from '@/lib/catalogMatching';

const STATUS_COLORS = {
  'Active': 'bg-emerald-50 text-emerald-700',
  'On Leave': 'bg-amber-50 text-amber-700',
  'Terminated': 'bg-red-50 text-red-700',
  'Pending Onboarding': 'bg-blue-50 text-blue-700',
};

const DEPT_COLORS = {
  'Sales': 'bg-purple-50 text-purple-700',
  'Operations': 'bg-teal-50 text-teal-700',
  'Finance': 'bg-blue-50 text-blue-700',
  'HR': 'bg-pink-50 text-pink-700',
  'Management': 'bg-slate-100 text-slate-700',
  'Admin': 'bg-slate-100 text-slate-700',
};

// Isolated dialog manager — never re-renders due to parent search/filter changes
function EmployeeDialogManager({ triggerRef }) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState(null);
  const queryClient = useQueryClient();

  // Expose open methods via ref
  triggerRef.current = {
    openNew: (preset) => { setEditingEmployee(preset || null); setDialogOpen(true); },
    openEdit: (emp) => { setEditingEmployee(emp); setDialogOpen(true); },
  };

  const handleSaved = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['employees'] });
  }, [queryClient]);

  return (
    <EmployeeFormDialog
      open={dialogOpen}
      onOpenChange={setDialogOpen}
      employee={editingEmployee}
      onSaved={handleSaved}
    />
  );
}

export default function EmployeeDirectory({ regionFilter = 'All Regions', departmentFilter, onboardingPreset, onPresetConsumed }) {
  const [search, setSearch] = useState('');
  const [filterDept, setFilterDept] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [sortBy, setSortBy] = useState('name_asc');
  const [activeTab, setActiveTab] = useState('active'); // active | inactive | archived
  const [projectsEmployee, setProjectsEmployee] = useState(null);
  const [docsEmployee, setDocsEmployee] = useState(null);
  const [onboardingEmployee, setOnboardingEmployee] = useState(null);
  const [timeOffEmployee, setTimeOffEmployee] = useState(null);
  const queryClient = useQueryClient();
  const dialogRef = useRef({});

  // Launch the Add Employee dialog with a prefilled onboarding checklist type
  // (triggered from the HR Portal "Onboard Office Staff" / "Onboard Sales Consultant" actions).
  useEffect(() => {
    if (!onboardingPreset) return;
    dialogRef.current.openNew?.(onboardingPreset);
    onPresetConsumed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onboardingPreset]);

  // The roster arrives already narrowed to the tab, region, status and typed
  // search on screen. Only the office/field split stays in the list below,
  // because "job title is none of these" can't be written as a query.
  const searchTerm = search.trim();
  const { data: employees = [], isLoading } = useQuery({
    queryKey: ['employees', regionFilter, departmentFilter, activeTab, filterStatus, searchTerm],
    queryFn: () => base44.entities.Employee.filter({
      ...(searchTerm ? {
        $or: [
          { full_name: { $regex: escapeRegex(searchTerm), $options: 'i' } },
          { email: { $regex: escapeRegex(searchTerm), $options: 'i' } },
          { job_title: { $regex: escapeRegex(searchTerm), $options: 'i' } },
        ],
      } : {}),
      ...(regionFilter && regionFilter !== 'All Regions' ? { region: regionFilter } : {}),
      ...(activeTab === 'archived'
        ? { is_archived: true }
        : {
          is_archived: { $ne: true },
          ...(activeTab === 'inactive' ? { status: 'Terminated' } : { status: { $ne: 'Terminated' } }),
        }),
      ...(filterStatus ? { status: filterStatus } : {}),
    }),
  });

  const { data: timeOffRecords = [] } = useQuery({
    queryKey: ['timeOff-all'],
    queryFn: () => base44.entities.TimeOffRecord.list(),
  });

  const activeLeaveByEmail = useMemo(() => {
    const map = {};
    timeOffRecords.forEach(r => {
      if (isActiveLeave(r) && r.employee_id) map[r.employee_id] = r;
    });
    return map;
  }, [timeOffRecords]);

  const filtered = employees.filter(e => {
    const matchDept = !filterDept || e.department === filterDept;
    const matchStatus = !filterStatus || e.status === filterStatus;
    const matchRegion = regionFilter === 'All Regions' || !regionFilter || e.region === regionFilter;
    const isFieldDept = ['Sales', 'Operations'].includes(e.department);
    const isFieldTitle = ['Renovation Consultant', 'Sales Representative', 'Sales Rep', 'Project Manager', 'Site Supervisor', 'Installer', 'Technician'].some(t => e.job_title?.includes(t));
    const isField = isFieldDept || isFieldTitle;
    const matchDeptType = departmentFilter === undefined ? true : 
      departmentFilter === 'office' ? !isField : 
      departmentFilter === 'field' ? isField : true;
    const matchTab = activeTab === 'archived' ? e.is_archived === true :
      activeTab === 'inactive' ? (!e.is_archived && e.status === 'Terminated') :
      (!e.is_archived && e.status !== 'Terminated');
    return matchDept && matchStatus && matchRegion && matchDeptType && matchTab;
  }).sort((a, b) => {
    if (sortBy === 'name_asc') return (a.full_name || '').localeCompare(b.full_name || '');
    if (sortBy === 'name_desc') return (b.full_name || '').localeCompare(a.full_name || '');
    if (sortBy === 'dept') return (a.department || '').localeCompare(b.department || '');
    if (sortBy === 'start_date') return new Date(b.start_date || 0) - new Date(a.start_date || 0);
    if (sortBy === 'newest') return new Date(b.created_date || 0) - new Date(a.created_date || 0);
    return 0;
  });

  const handleDelete = async (id) => {
    if (!confirm('Delete this employee record?')) return;
    await base44.entities.Employee.delete(id);
    queryClient.invalidateQueries({ queryKey: ['employees'] });
  };

  const handleStatusChange = async (emp, updates) => {
    await base44.entities.Employee.update(emp.id, updates);
    queryClient.invalidateQueries({ queryKey: ['employees'] });
  };

  return (
    <div className="space-y-4">
      {/* Status Tabs */}
      <div className="flex gap-1 border-b border-border">
        {[
          { key: 'active', label: 'Active' },
          { key: 'inactive', label: 'Inactive' },
          { key: 'archived', label: 'Archived' },
        ].map(tab => (
          <button
            key={tab.key}
            onClick={() => { setActiveTab(tab.key); setFilterStatus(''); }}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors -mb-px ${activeTab === tab.key ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2 items-center justify-between">
        <div className="flex gap-2 flex-wrap flex-1">
          <div className="relative min-w-52">
            <Search className="absolute left-2.5 top-2.5 w-4 h-4 text-muted-foreground" />
            <Input className="pl-8 h-9 text-sm" placeholder="Search employees..." value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <select className="h-9 text-sm border border-input rounded-md px-2 bg-transparent focus:outline-none" value={filterDept} onChange={e => setFilterDept(e.target.value)}>
            <option value="">All Departments</option>
            {['Sales','Operations','Finance','HR','Management','Admin'].map(d => <option key={d} value={d}>{d}</option>)}
          </select>
          {activeTab === 'active' && (
            <select className="h-9 text-sm border border-input rounded-md px-2 bg-transparent focus:outline-none" value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
              <option value="">All Statuses</option>
              {['Active','On Leave','Pending Onboarding'].map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          )}
          <select className="h-9 text-sm border border-input rounded-md px-2 bg-transparent focus:outline-none" value={sortBy} onChange={e => setSortBy(e.target.value)}>
            <option value="name_asc">Name A→Z</option>
            <option value="name_desc">Name Z→A</option>
            <option value="dept">Department</option>
            <option value="start_date">Start Date (Recent)</option>
            <option value="newest">Newest Added</option>
          </select>
        </div>
        <Button size="sm" className="gap-2 shrink-0" onClick={() => dialogRef.current.openNew?.()}>
          <Plus className="w-4 h-4" /> Add Employee
        </Button>
      </div>

      {isLoading ? (
        <div className="text-center py-12 text-muted-foreground text-sm">Loading...</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground text-sm">No employees found.</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map(emp => (
            <div key={emp.id} className="bg-card border border-border rounded-xl p-4 space-y-3 hover:shadow-md transition-shadow">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-sm shrink-0">
                    {emp.full_name?.split(' ').map(n => n[0]).slice(0,2).join('').toUpperCase()}
                  </div>
                  <div>
                    <p className="font-semibold text-sm text-foreground">{emp.full_name}</p>
                    <p className="text-xs text-muted-foreground">{emp.job_title || '—'}</p>
                  </div>
                </div>
                <div className="flex gap-1 shrink-0">
                  {emp.is_archived ? (
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-emerald-600" title="Restore" onClick={() => handleStatusChange(emp, { is_archived: false, status: 'Active' })}>
                      <ArchiveRestore className="w-3.5 h-3.5" />
                    </Button>
                  ) : emp.status === 'Terminated' ? (
                    <>
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-emerald-600" title="Reactivate" onClick={() => handleStatusChange(emp, { status: 'Active' })}>
                        <ArchiveRestore className="w-3.5 h-3.5" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-orange-600" title="Archive" onClick={() => { if (confirm(`Archive "${emp.full_name}"?`)) handleStatusChange(emp, { is_archived: true }); }}>
                        <Archive className="w-3.5 h-3.5" />
                      </Button>
                    </>
                  ) : (
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-amber-600" title="Mark Inactive" onClick={() => handleStatusChange(emp, { status: 'Terminated' })}>
                      <PowerOff className="w-3.5 h-3.5" />
                    </Button>
                  )}
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => dialogRef.current.openEdit?.(emp)}><Pencil className="w-3.5 h-3.5" /></Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => handleDelete(emp.id)}><Trash2 className="w-3.5 h-3.5" /></Button>
                </div>
              </div>

              <div className="flex gap-2 flex-wrap">
                {emp.status && <span className={`text-xs font-medium rounded-full px-2 py-0.5 ${STATUS_COLORS[emp.status] || 'bg-muted text-muted-foreground'}`}>{emp.status}</span>}
                {emp.department && <span className={`text-xs font-medium rounded-full px-2 py-0.5 ${DEPT_COLORS[emp.department] || 'bg-muted text-muted-foreground'}`}>{emp.department}</span>}
                {emp.employment_type && <span className="text-xs font-medium rounded-full px-2 py-0.5 bg-slate-100 text-slate-600">{emp.employment_type}</span>}
                {activeLeaveByEmail[emp.id] && (
                  <span className={`text-xs font-medium rounded-full px-2 py-0.5 border flex items-center gap-1 ${LEAVE_TYPE_COLORS[activeLeaveByEmail[emp.id].leave_type] || LEAVE_TYPE_COLORS['Other']}`}>
                    <Plane className="w-2.5 h-2.5" />
                    {activeLeaveByEmail[emp.id].leave_type}
                  </span>
                )}
              </div>

              <div className="space-y-1 text-xs text-muted-foreground">
                {emp.email && <div className="flex items-center gap-1.5"><Mail className="w-3 h-3 shrink-0" /><span className="truncate">{emp.email}</span></div>}
                {emp.phone && <div className="flex items-center gap-1.5"><Phone className="w-3 h-3 shrink-0" />{emp.phone}</div>}
                {emp.region && <div className="flex items-center gap-1.5"><MapPin className="w-3 h-3 shrink-0" />{emp.region}{emp.store_number ? ` · Store ${emp.store_number}` : ''}</div>}
              </div>

              {emp.manager_name && (
                <div className="text-xs text-muted-foreground border-t border-border pt-2">
                  Reports to: <span className="font-medium text-foreground">{emp.manager_name}</span>
                </div>
              )}

              {(emp.status === 'Pending Onboarding' || emp.onboarding_checklist) && Object.keys(emp.onboarding_checklist || {}).length > 0 && (
                <div className="border-t border-border pt-2">
                  <OnboardingProgressMini checklist={emp.onboarding_checklist} />
                </div>
              )}

              <div className="border-t border-border pt-2 flex gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="flex-1 h-7 text-xs gap-1.5 text-muted-foreground hover:text-primary justify-start"
                  onClick={() => setProjectsEmployee(emp)}
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Projects
                  {(emp.assigned_quote_ids?.length > 0) && (
                    <span className="ml-auto bg-primary/10 text-primary rounded-full px-1.5 py-0.5 text-xs font-semibold">
                      {emp.assigned_quote_ids.length}
                    </span>
                  )}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="flex-1 h-7 text-xs gap-1.5 text-muted-foreground hover:text-amber-600 justify-start"
                  onClick={() => setTimeOffEmployee(emp)}
                >
                  <Plane className="w-3.5 h-3.5" />
                  Time Off
                  {activeLeaveByEmail[emp.id] && (
                    <span className="ml-auto bg-amber-100 text-amber-700 rounded-full px-1.5 py-0.5 text-xs font-semibold">
                      On
                    </span>
                  )}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="flex-1 h-7 text-xs gap-1.5 text-muted-foreground hover:text-blue-600 justify-start"
                  onClick={() => setDocsEmployee(emp)}
                >
                  <FileText className="w-3.5 h-3.5" />
                  Docs
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className={`flex-1 h-7 text-xs gap-1.5 justify-start ${emp.status === 'Pending Onboarding' ? 'text-amber-600 hover:text-amber-700' : 'text-muted-foreground hover:text-amber-600'}`}
                  onClick={() => setOnboardingEmployee(emp)}
                >
                  <ClipboardList className="w-3.5 h-3.5" />
                  Onboard
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <EmployeeDialogManager triggerRef={dialogRef} />

      {/* Documents Side Panel */}
      {docsEmployee && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDocsEmployee(null)} />
          <div className="relative z-10 w-full max-w-lg bg-background shadow-2xl flex flex-col h-full">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <div>
                <p className="font-semibold text-foreground">{docsEmployee.full_name}</p>
                <p className="text-xs text-muted-foreground">{docsEmployee.job_title || 'Employee'} · HR Documents</p>
              </div>
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setDocsEmployee(null)}>
                <X className="w-4 h-4" />
              </Button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              <EmployeeDocumentsPanel
                employee={docsEmployee}
                onUpdated={() => {
                  queryClient.invalidateQueries({ queryKey: ['employees'] });
                  base44.entities.Employee.filter({ id: docsEmployee.id }).then(res => {
                    if (res?.[0]) setDocsEmployee(res[0]);
                  }).catch(() => {});
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Onboarding Side Panel */}
      {onboardingEmployee && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOnboardingEmployee(null)} />
          <div className="relative z-10 w-full max-w-lg bg-background shadow-2xl flex flex-col h-full">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <div>
                <p className="font-semibold text-foreground">{onboardingEmployee.full_name}</p>
                <p className="text-xs text-muted-foreground">{onboardingEmployee.job_title || 'Employee'} · Onboarding Tracker</p>
              </div>
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setOnboardingEmployee(null)}>
                <X className="w-4 h-4" />
              </Button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              <OnboardingTrackerPanel
                employee={onboardingEmployee}
                onUpdated={() => {
                  queryClient.invalidateQueries({ queryKey: ['employees'] });
                  base44.entities.Employee.filter({ id: onboardingEmployee.id }).then(res => {
                    if (res?.[0]) setOnboardingEmployee(res[0]);
                  }).catch(() => {});
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Projects Side Panel */}
      {projectsEmployee && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-black/40" onClick={() => setProjectsEmployee(null)} />
          <div className="relative z-10 w-full max-w-lg bg-background shadow-2xl flex flex-col h-full">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <div>
                <p className="font-semibold text-foreground">{projectsEmployee.full_name}</p>
                <p className="text-xs text-muted-foreground">{projectsEmployee.job_title || 'Employee'} · Assigned Projects</p>
              </div>
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setProjectsEmployee(null)}>
                <X className="w-4 h-4" />
              </Button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              <EmployeeProjectsPanel
                employee={projectsEmployee}
                onUpdated={() => {
                  queryClient.invalidateQueries({ queryKey: ['employees'] });
                  // Re-sync local state so count badge updates without closing
                  base44.entities.Employee.filter({ id: projectsEmployee.id }).then(res => {
                    if (res?.[0]) setProjectsEmployee(res[0]);
                  }).catch(() => {});
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Time-Off Side Panel */}
      {timeOffEmployee && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-black/40" onClick={() => setTimeOffEmployee(null)} />
          <div className="relative z-10 w-full max-w-lg bg-background shadow-2xl flex flex-col h-full">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <div>
                <p className="font-semibold text-foreground">{timeOffEmployee.full_name}</p>
                <p className="text-xs text-muted-foreground">{timeOffEmployee.job_title || 'Employee'} · Time Off / Leave</p>
              </div>
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setTimeOffEmployee(null)}>
                <X className="w-4 h-4" />
              </Button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              <TimeOffPanel
                employee={timeOffEmployee}
                onUpdated={() => {
                  queryClient.invalidateQueries({ queryKey: ['employees'] });
                  queryClient.invalidateQueries({ queryKey: ['timeOff-all'] });
                  base44.entities.Employee.filter({ id: timeOffEmployee.id }).then(res => {
                    if (res?.[0]) setTimeOffEmployee(res[0]);
                  }).catch(() => {});
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}