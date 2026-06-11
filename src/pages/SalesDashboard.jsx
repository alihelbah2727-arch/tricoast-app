import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  UserCheck, Users, TrendingUp, FileSignature, ArrowRight,
  CheckCircle2, Clock, DollarSign, BarChart2, AlertCircle, FileText,
} from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import LeadsByRenoTypeChart from '@/components/LeadsByRenoTypeChart';
import LeadConversionByTemperatureChart from '@/components/sales/LeadConversionByTemperatureChart';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, PieChart, Pie, Legend } from 'recharts';

const STATUS_COLORS_MAP = {
  New: '#3b82f6',
  'In Progress': '#f59e0b',
  'On Hold': '#6b7280',
  Pending: '#8b5cf6',
  Lost: '#ef4444',
  Sold: '#10b981',
  'No Opportunity': '#9ca3af',
};

const BAR_COLORS = ['#ea580c', '#1e3a5f', '#0d9488', '#7c3aed', '#db2777', '#ca8a04', '#16a34a'];

export default function SalesDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAdmin = user?.role === 'admin';
  const isDataAdmin = user?.role === 'data_admin';

  const { data: leads = [], isLoading: leadsLoading } = useQuery({
    queryKey: ['sales-dash-leads', user?.email],
    queryFn: () => {
      if (!user) return [];
      if (isAdmin || isDataAdmin) return base44.entities.Lead.list('-created_date', 500);
      return base44.entities.Lead.filter({ assigned_to_email: user.email }, '-created_date', 500);
    },
    enabled: !!user,
  });

  const { data: customers = [], isLoading: customersLoading } = useQuery({
    queryKey: ['sales-dash-customers', user?.email],
    queryFn: () => {
      if (!user) return [];
      if (isAdmin || isDataAdmin) return base44.entities.Customer.list('-created_date', 200);
      return base44.entities.Customer.filter({ assigned_to_email: user.email }, '-created_date', 200);
    },
    enabled: !!user,
  });

  const { data: quotes = [], isLoading: quotesLoading } = useQuery({
    queryKey: ['sales-dash-quotes', user?.email],
    queryFn: () => {
      if (isAdmin) return base44.entities.Quote.list('-updated_date', 500);
      return base44.entities.Quote.filter({ sales_rep_email: user.email }, '-updated_date', 500);
    },
    enabled: !!user,
  });

  const { data: allUsers = [] } = useQuery({
    queryKey: ['sales-dash-users'],
    queryFn: () => base44.entities.User.list(),
    enabled: isAdmin,
  });

  const salesReps = useMemo(() => allUsers.filter(u => ['user', 'sales_manager'].includes(u.role)), [allUsers]);

  // --- Leads stats ---
  const newLeads = leads.filter(l => l.status === 'New').length;
  const inProgressLeads = leads.filter(l => l.status === 'In Progress').length;
  const soldLeads = leads.filter(l => l.status === 'Sold').length;

  // --- Quote-to-Sold Conversion Rate ---
  const activeQuotes = quotes.filter(q => q.is_active !== false);
  const soldQuotes = activeQuotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full').length;
  const conversionRate = activeQuotes.length > 0 ? Math.round((soldQuotes / activeQuotes.length) * 100) : 0;
  const recentLeads = [...leads].slice(0, 5);

  // --- Customers stats ---
  const thisMonth = new Date();
  thisMonth.setDate(1);
  const newCustomersThisMonth = customers.filter(c => c.created_date && new Date(c.created_date) >= thisMonth).length;
  const recentCustomers = [...customers].slice(0, 5);

  // --- Signed Contracts stats ---
  const signedQuotes = useMemo(() => quotes.filter(q => q.customer_signature), [quotes]);
  const bothSigned = signedQuotes.filter(q => q.customer_signature && q.rep_signature).length;
  const awaitingRep = signedQuotes.filter(q => q.customer_signature && !q.rep_signature).length;

  const now = new Date();
  const yearStart = new Date(now.getFullYear(), 0, 1);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const contractValueYTD = signedQuotes
    .filter(q => q.customer_signature_date && new Date(q.customer_signature_date) >= yearStart)
    .reduce((sum, q) => sum + (q.total || 0), 0);

  const contractValueThisMonth = signedQuotes
    .filter(q => q.customer_signature_date && new Date(q.customer_signature_date) >= monthStart)
    .reduce((sum, q) => sum + (q.total || 0), 0);

  const contractValue = signedQuotes.reduce((sum, q) => sum + (q.total || 0), 0);
  const recentContracts = [...signedQuotes].slice(0, 5);

  const [selectedStatus, setSelectedStatus] = useState(null);
  const [activeTab, setActiveTab] = useState('leads');

  // --- Leads by status pie chart ---
  const leadsByStatus = useMemo(() => {
    const counts = {};
    leads.forEach(l => { counts[l.status] = (counts[l.status] || 0) + 1; });
    return Object.entries(counts).map(([status, count]) => ({
      name: status,
      value: count,
      color: STATUS_COLORS_MAP[status] || '#9ca3af',
    }));
  }, [leads]);

  const filteredLeadsByStatus = useMemo(() => {
    if (!selectedStatus) return recentLeads;
    return leads.filter(l => l.status === selectedStatus).slice(0, 10);
  }, [selectedStatus, leads, recentLeads]);

  // --- Lead Performance chart ---
  const repChartData = useMemo(() => {
    return salesReps.map(rep => {
      const repLeads = leads.filter(l => l.assigned_to_email === rep.email);
      return {
        name: rep.full_name?.split(' ')[0] || rep.email?.split('@')[0] || '?',
        total: repLeads.length,
        Sold: repLeads.filter(l => l.status === 'Sold').length,
        'In Progress': repLeads.filter(l => l.status === 'In Progress').length,
      };
    }).filter(r => r.total > 0).sort((a, b) => b.total - a.total).slice(0, 8);
  }, [salesReps, leads]);

  // --- Conversion Rate by Rep chart ---
  const conversionByRepData = useMemo(() => {
    return salesReps.map(rep => {
      const repLeads = leads.filter(l => l.assigned_to_email === rep.email);
      const total = repLeads.length;
      const sold = repLeads.filter(l => l.status === 'Sold').length;
      const rate = total > 0 ? Math.round((sold / total) * 100) : 0;
      return {
        name: rep.full_name?.split(' ')[0] || rep.email?.split('@')[0] || '?',
        fullName: rep.full_name || rep.email,
        rate,
        sold,
        total,
      };
    }).filter(r => r.total > 0).sort((a, b) => b.rate - a.rate);
  }, [salesReps, leads]);

  const isLoading = leadsLoading || customersLoading || quotesLoading;

  if (isLoading) {
    return (
      <div className="flex justify-center py-20">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold">Sales Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-1">Overview of leads, customers, performance &amp; contracts</p>
      </div>

      {/* Top KPI row */}
      <div className={`grid gap-4 ${isDataAdmin ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6'}`}>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Total Leads</p>
          <p className="text-3xl font-bold">{leads.length}</p>
          <p className="text-xs text-blue-600 mt-1">{newLeads} new</p>
        </Card>
        {!isDataAdmin && <>
          <Card className="p-4">
            <p className="text-xs text-muted-foreground mb-1">Conversion Rate</p>
            <p className="text-3xl font-bold text-emerald-600">{conversionRate}%</p>
            <p className="text-xs text-muted-foreground mt-1">{soldQuotes} of {activeQuotes.length} quoted</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-muted-foreground mb-1">Avg Deal Size</p>
            <p className="text-2xl font-bold text-blue-600">{soldQuotes > 0 ? formatCurrency(activeQuotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full').reduce((s, q) => s + (q.total || 0), 0) / soldQuotes) : '$0'}</p>
            <p className="text-xs text-muted-foreground mt-1">per sold quote</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-muted-foreground mb-1">Quota Attainment</p>
            <p className="text-3xl font-bold text-amber-600">{soldQuotes}</p>
            <p className="text-xs text-muted-foreground mt-1">deals closed</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-muted-foreground mb-1">Total Customers</p>
            <p className="text-3xl font-bold">{customers.length}</p>
            <p className="text-xs text-primary mt-1">+{newCustomersThisMonth} this month</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-muted-foreground mb-1">Contract Value</p>
            <p className="text-2xl font-bold text-purple-600">{formatCurrency(contractValueThisMonth)}</p>
            <p className="text-xs text-muted-foreground mt-1">{formatCurrency(contractValueYTD)} YTD</p>
          </Card>
        </>}
      </div>

      {/* Tile Grid */}
      <div className={`grid gap-6 grid-cols-1 ${isAdmin ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>

        {/* ── TILE 1: Leads & Customers ── */}
        <Card
          className={`overflow-hidden flex flex-col cursor-pointer transition-all ${activeTab === 'leads' ? 'ring-2 ring-primary shadow-md' : 'hover:shadow-md'}`}
          onClick={() => setActiveTab('leads')}
        >
          <div className="px-5 py-4 border-b flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className={`p-1.5 rounded-lg ${activeTab === 'leads' ? 'bg-primary' : 'bg-blue-100'}`}>
                <UserCheck className={`w-4 h-4 ${activeTab === 'leads' ? 'text-white' : 'text-blue-600'}`} />
              </div>
              <h2 className="font-semibold text-sm">Leads &amp; Customers</h2>
            </div>
            {activeTab === 'leads' && <span className="text-xs text-primary font-medium">Active</span>}
          </div>
          {/* Leads section */}
          <div className="px-5 py-3 flex items-center justify-between border-b bg-muted/30">
            <div className="flex gap-3">
              <span className="text-xs text-blue-600 font-medium">{newLeads} New</span>
              <span className="text-xs text-amber-600 font-medium">{inProgressLeads} In Progress</span>
              <span className="text-xs text-emerald-600 font-medium">{soldLeads} Sold</span>
            </div>
            <Button variant="ghost" size="sm" className="gap-1 text-xs h-6" onClick={() => navigate('/leads')}>
              Leads <ArrowRight className="w-3 h-3" />
            </Button>
          </div>
          <div className="divide-y">
            {recentLeads.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">No leads yet</p>
            ) : recentLeads.map(lead => (
              <div key={lead.id} className="flex items-center justify-between px-5 py-2.5 hover:bg-muted/20 cursor-pointer" onClick={() => navigate('/leads')}>
                <div>
                  <p className="text-sm font-medium">{lead.customer_name}</p>
                  <p className="text-xs text-muted-foreground">{lead.renovation_type || '—'} · {lead.region || '—'}</p>
                </div>
                <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                  lead.status === 'New' ? 'bg-blue-50 text-blue-700' :
                  lead.status === 'Sold' ? 'bg-emerald-50 text-emerald-700' :
                  lead.status === 'In Progress' ? 'bg-amber-50 text-amber-700' :
                  'bg-muted text-muted-foreground'
                }`}>{lead.status}</span>
              </div>
            ))}
          </div>
          {/* Customers section */}
          <div className="px-5 py-3 flex items-center justify-between border-t border-b bg-muted/30 mt-auto">
            <div className="flex gap-3">
              <span className="text-xs text-muted-foreground font-medium">{customers.length} Total Customers</span>
              <span className="text-xs text-primary font-medium">+{newCustomersThisMonth} this month</span>
            </div>
            <Button variant="ghost" size="sm" className="gap-1 text-xs h-6" onClick={() => navigate('/customers')}>
              Customers <ArrowRight className="w-3 h-3" />
            </Button>
          </div>
          <div className="divide-y">
            {recentCustomers.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">No customers yet</p>
            ) : recentCustomers.map(c => (
              <div key={c.id} className="flex items-center justify-between px-5 py-2.5 hover:bg-muted/20 cursor-pointer" onClick={() => navigate('/customers')}>
                <div>
                  <p className="text-sm font-medium">{c.name}</p>
                  <p className="text-xs text-muted-foreground">{c.email || '—'}</p>
                </div>
                <span className="text-xs text-muted-foreground">{c.region || '—'}</span>
              </div>
            ))}
          </div>
        </Card>

        {/* ── TILE 2: Quotes & Contracts ── */}
        {!isDataAdmin && (
          <Card
            className={`overflow-hidden flex flex-col cursor-pointer transition-all ${activeTab === 'quotes' ? 'ring-2 ring-primary shadow-md' : 'hover:shadow-md'}`}
            onClick={() => setActiveTab('quotes')}
          >
            <div className="px-5 py-4 border-b flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className={`p-1.5 rounded-lg ${activeTab === 'quotes' ? 'bg-primary' : 'bg-secondary/10'}`}>
                  <FileText className={`w-4 h-4 ${activeTab === 'quotes' ? 'text-white' : 'text-secondary'}`} />
                </div>
                <h2 className="font-semibold text-sm">Quotes &amp; Contracts</h2>
              </div>
              {activeTab === 'quotes' && <span className="text-xs text-primary font-medium">Active</span>}
            </div>
            {/* Recent Quotes */}
            <div className="px-5 py-3 flex items-center justify-between border-b bg-muted/30">
              <span className="text-xs font-medium text-muted-foreground">Recent Quotes</span>
              <Button variant="ghost" size="sm" className="gap-1 text-xs h-6" onClick={() => navigate('/')}>
                View All <ArrowRight className="w-3 h-3" />
              </Button>
            </div>
            <div className="divide-y">
              {quotes.slice(0, 5).length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">No quotes yet</p>
              ) : quotes.slice(0, 5).map(q => (
                <div key={q.id} className="flex items-center justify-between px-5 py-2.5 hover:bg-muted/20 cursor-pointer" onClick={() => navigate(`/quote-preview/${q.id}`)}>
                  <div>
                    <p className="text-sm font-medium">{q.customer_name}</p>
                    <p className="text-xs text-muted-foreground font-mono">{q.quote_number} · {q.renovation_type || '—'}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold">{formatCurrency(q.total || 0)}</span>
                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                      q.status === 'Sold' || q.status === 'Sold Paid in Full' ? 'bg-emerald-50 text-emerald-700' :
                      q.status === 'Sent' ? 'bg-blue-50 text-blue-700' :
                      q.status === 'Pending' ? 'bg-amber-50 text-amber-700' :
                      'bg-muted text-muted-foreground'
                    }`}>{q.status}</span>
                  </div>
                </div>
              ))}
            </div>
            {/* Signed Contracts */}
            <div className="px-5 py-3 flex items-center justify-between border-t border-b bg-muted/30 mt-auto">
              <div className="flex gap-3 flex-wrap">
                <div className="flex items-center gap-1 text-xs">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="text-emerald-700 font-medium">{bothSigned} Fully Signed</span>
                </div>
                <div className="flex items-center gap-1 text-xs">
                  <Clock className="w-3.5 h-3.5 text-amber-500" />
                  <span className="text-amber-600 font-medium">{awaitingRep} Awaiting Rep</span>
                </div>
              </div>
              <Button variant="ghost" size="sm" className="gap-1 text-xs h-6" onClick={() => navigate('/signed-contracts')}>
                Contracts <ArrowRight className="w-3 h-3" />
              </Button>
            </div>
            <div className="divide-y">
              {recentContracts.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">No signed contracts yet</p>
              ) : recentContracts.slice(0, 5).map(q => (
                <div key={q.id} className="flex items-center justify-between px-5 py-2.5 hover:bg-muted/20 cursor-pointer" onClick={() => navigate(`/quote-preview/${q.id}`)}>
                  <div>
                    <p className="text-sm font-medium">{q.customer_name}</p>
                    <p className="text-xs text-muted-foreground font-mono">{q.quote_number}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold">{formatCurrency(q.total)}</span>
                    {q.rep_signature ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <Clock className="w-4 h-4 text-amber-400" />}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* ── TILE 3: Performance (admin only) ── */}
        {isAdmin && (
          <Card
            className={`overflow-hidden flex flex-col cursor-pointer transition-all ${activeTab === 'performance' ? 'ring-2 ring-primary shadow-md' : 'hover:shadow-md'}`}
            onClick={() => setActiveTab('performance')}
          >
            <div className="px-5 py-4 border-b flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className={`p-1.5 rounded-lg ${activeTab === 'performance' ? 'bg-primary' : 'bg-amber-100'}`}>
                  <TrendingUp className={`w-4 h-4 ${activeTab === 'performance' ? 'text-white' : 'text-amber-600'}`} />
                </div>
                <h2 className="font-semibold text-sm">Performance</h2>
              </div>
              {activeTab === 'performance' && <span className="text-xs text-primary font-medium">Active</span>}
              <Button variant="ghost" size="sm" className="gap-1.5 text-xs" onClick={e => { e.stopPropagation(); navigate('/lead-performance'); }}>
                Full Report <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </div>
            <div className="p-5 flex-1">
              <p className="text-xs font-medium text-muted-foreground mb-3">Lead Volume by Rep</p>
              {repChartData.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
                  <BarChart2 className="w-8 h-8 mb-2 opacity-30" />
                  <p className="text-sm">No rep data</p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={180}>
                  <BarChart data={repChartData} barCategoryGap="30%">
                    <XAxis dataKey="name" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10 }} axisLine={false} tickLine={false} width={20} />
                    <Tooltip content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const d = payload[0]?.payload;
                      return (
                        <div className="bg-card border rounded-lg shadow-lg p-2 text-xs">
                          <p className="font-semibold">{d.name}</p>
                          <p>Total: {d.total} · Sold: <span className="text-emerald-600">{d.Sold}</span></p>
                        </div>
                      );
                    }} />
                    <Bar dataKey="total" radius={[4, 4, 0, 0]}>
                      {repChartData.map((_, i) => <Cell key={i} fill={BAR_COLORS[i % BAR_COLORS.length]} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
              <p className="text-xs font-medium text-muted-foreground mt-4 mb-3">Conversion Rate by Rep</p>
              {conversionByRepData.length === 0 ? null : (
                <ResponsiveContainer width="100%" height={Math.min(180, conversionByRepData.length * 36)}>
                  <BarChart data={conversionByRepData} layout="vertical" barCategoryGap="25%">
                    <XAxis type="number" domain={[0, 100]} tickFormatter={v => `${v}%`} tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="name" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} width={55} />
                    <Tooltip content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const d = payload[0]?.payload;
                      return (
                        <div className="bg-card border rounded-lg shadow-lg p-2 text-xs">
                          <p className="font-semibold">{d.fullName}</p>
                          <p className="text-emerald-600 font-bold">{d.rate}%</p>
                          <p className="text-muted-foreground">{d.sold}/{d.total} leads</p>
                        </div>
                      );
                    }} />
                    <Bar dataKey="rate" radius={[0, 4, 4, 0]}>
                      {conversionByRepData.map((entry, i) => (
                        <Cell key={i} fill={entry.rate >= 40 ? '#10b981' : entry.rate >= 20 ? '#f59e0b' : '#ef4444'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </Card>
        )}
      </div>

      {/* Expanded Detail Panel */}
      {activeTab === 'leads' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Recent Leads full list */}
            <Card className="overflow-hidden">
              <div className="px-5 py-4 border-b flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-blue-100"><UserCheck className="w-4 h-4 text-blue-600" /></div>
                  <h2 className="font-semibold text-sm">Recent Leads</h2>
                </div>
                <Button variant="ghost" size="sm" className="gap-1.5 text-xs" onClick={e => { e.stopPropagation(); navigate('/leads'); }}>
                  View All <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </div>
              <div className="px-5 py-3 flex gap-4 border-b bg-muted/30">
                <span className="text-xs text-blue-600 font-medium">{newLeads} New</span>
                <span className="text-xs text-amber-600 font-medium">{inProgressLeads} In Progress</span>
                <span className="text-xs text-emerald-600 font-medium">{soldLeads} Sold</span>
              </div>
              <div className="divide-y max-h-96 overflow-y-auto">
                {recentLeads.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-8">No leads yet</p>
                ) : recentLeads.map(lead => (
                  <div key={lead.id} className="flex items-center justify-between px-5 py-3 hover:bg-muted/20 cursor-pointer" onClick={() => navigate('/leads')}>
                    <div>
                      <p className="text-sm font-medium">{lead.customer_name}</p>
                      <p className="text-xs text-muted-foreground">{lead.renovation_type || '—'} · {lead.region || '—'}</p>
                    </div>
                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                      lead.status === 'New' ? 'bg-blue-50 text-blue-700' :
                      lead.status === 'Sold' ? 'bg-emerald-50 text-emerald-700' :
                      lead.status === 'In Progress' ? 'bg-amber-50 text-amber-700' :
                      'bg-muted text-muted-foreground'
                    }`}>{lead.status}</span>
                  </div>
                ))}
              </div>
            </Card>
            {/* Leads by Status Pie */}
            <Card className="overflow-hidden">
              <div className="px-5 py-4 border-b flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-blue-100"><UserCheck className="w-4 h-4 text-blue-600" /></div>
                  <h2 className="font-semibold text-sm">Leads by Status</h2>
                </div>
                {selectedStatus && (
                  <button onClick={() => setSelectedStatus(null)} className="text-xs text-muted-foreground hover:text-foreground underline">Clear filter</button>
                )}
              </div>
              <div className="p-5">
                {leadsByStatus.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-10 text-muted-foreground">
                    <AlertCircle className="w-10 h-10 mb-2 opacity-30" />
                    <p className="text-sm">No lead data available</p>
                  </div>
                ) : (
                  <>
                    <p className="text-xs text-muted-foreground mb-3 text-center">Click a slice to filter leads below</p>
                    <ResponsiveContainer width="100%" height={220}>
                      <PieChart>
                        <Pie data={leadsByStatus} cx="50%" cy="50%" innerRadius={55} outerRadius={90} paddingAngle={3} dataKey="value"
                          label={({ name, value }) => `${name}: ${value}`} labelLine={false} cursor="pointer"
                          onClick={(entry) => setSelectedStatus(prev => prev === entry.name ? null : entry.name)}>
                          {leadsByStatus.map((entry, i) => (
                            <Cell key={i} fill={entry.color}
                              opacity={selectedStatus && selectedStatus !== entry.name ? 0.35 : 1}
                              stroke={selectedStatus === entry.name ? '#1e293b' : 'none'}
                              strokeWidth={selectedStatus === entry.name ? 2 : 0} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(value, name) => [value, name]} />
                        <Legend iconType="circle" iconSize={8} formatter={(value) => <span className="text-xs">{value}</span>} />
                      </PieChart>
                    </ResponsiveContainer>
                    {selectedStatus && (
                      <div className="mt-3 border-t pt-3">
                        <p className="text-xs font-semibold text-muted-foreground mb-2 uppercase tracking-wide">{selectedStatus} leads ({filteredLeadsByStatus.length})</p>
                        <div className="space-y-1.5 max-h-40 overflow-y-auto">
                          {filteredLeadsByStatus.map(lead => (
                            <div key={lead.id} className="flex items-center justify-between px-3 py-2 bg-muted/30 rounded-lg hover:bg-muted/50 cursor-pointer text-sm" onClick={() => navigate('/leads')}>
                              <div>
                                <p className="font-medium">{lead.customer_name}</p>
                                <p className="text-xs text-muted-foreground">{lead.renovation_type || '—'} · {lead.region || '—'}</p>
                              </div>
                              <ArrowRight className="w-3.5 h-3.5 text-muted-foreground" />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </Card>
          </div>
          <LeadConversionByTemperatureChart leads={leads} />
          <LeadsByRenoTypeChart />
        </div>
      )}

      {activeTab === 'quotes' && !isDataAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-secondary/10"><FileText className="w-4 h-4 text-secondary" /></div>
                <h2 className="font-semibold text-sm">Recent Quotes</h2>
              </div>
              <Button variant="ghost" size="sm" className="gap-1.5 text-xs" onClick={() => navigate('/')}>
                View All <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </div>
            <div className="divide-y max-h-96 overflow-y-auto">
              {quotes.slice(0, 20).length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-8">No quotes yet</p>
              ) : quotes.slice(0, 20).map(q => (
                <div key={q.id} className="flex items-center justify-between px-5 py-3 hover:bg-muted/20 cursor-pointer" onClick={() => navigate(`/quote-preview/${q.id}`)}>
                  <div>
                    <p className="text-sm font-medium">{q.customer_name}</p>
                    <p className="text-xs text-muted-foreground font-mono">{q.quote_number} · {q.renovation_type || '—'}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-semibold">{formatCurrency(q.total || 0)}</span>
                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                      q.status === 'Sold' || q.status === 'Sold Paid in Full' ? 'bg-emerald-50 text-emerald-700' :
                      q.status === 'Sent' ? 'bg-blue-50 text-blue-700' :
                      q.status === 'Pending' ? 'bg-amber-50 text-amber-700' :
                      'bg-muted text-muted-foreground'
                    }`}>{q.status}</span>
                  </div>
                </div>
              ))}
            </div>
          </Card>
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-emerald-100"><FileSignature className="w-4 h-4 text-emerald-600" /></div>
                <h2 className="font-semibold text-sm">Signed Contracts</h2>
              </div>
              <Button variant="ghost" size="sm" className="gap-1.5 text-xs" onClick={() => navigate('/signed-contracts')}>
                View All <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </div>
            <div className="px-5 py-3 flex gap-5 border-b bg-muted/30">
              <div className="flex items-center gap-1.5 text-xs"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /><span className="text-emerald-700 font-medium">{bothSigned} Fully Signed</span></div>
              <div className="flex items-center gap-1.5 text-xs"><Clock className="w-3.5 h-3.5 text-amber-500" /><span className="text-amber-600 font-medium">{awaitingRep} Awaiting Rep</span></div>
              <div className="flex items-center gap-1.5 text-xs"><DollarSign className="w-3.5 h-3.5 text-purple-500" /><span className="text-purple-700 font-medium">{formatCurrency(contractValue)}</span></div>
            </div>
            <div className="divide-y max-h-96 overflow-y-auto">
              {recentContracts.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-8">No signed contracts yet</p>
              ) : recentContracts.map(q => (
                <div key={q.id} className="flex items-center justify-between px-5 py-3 hover:bg-muted/20 cursor-pointer" onClick={() => navigate(`/quote-preview/${q.id}`)}>
                  <div>
                    <p className="text-sm font-medium">{q.customer_name}</p>
                    <p className="text-xs text-muted-foreground font-mono">{q.quote_number} · {q.renovation_type || '—'}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold">{formatCurrency(q.total)}</span>
                    {q.rep_signature ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <Clock className="w-4 h-4 text-amber-400" />}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {activeTab === 'performance' && isAdmin && (
        <div className="space-y-6">
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-amber-100"><TrendingUp className="w-4 h-4 text-amber-600" /></div>
                <h2 className="font-semibold text-sm">Lead Volume by Rep</h2>
              </div>
              <Button variant="ghost" size="sm" className="gap-1.5 text-xs" onClick={() => navigate('/lead-performance')}>
                Full Report <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </div>
            <div className="p-5">
              {repChartData.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-10 text-muted-foreground">
                  <BarChart2 className="w-10 h-10 mb-2 opacity-30" /><p className="text-sm">No rep data available</p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={repChartData} barCategoryGap="30%">
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} width={24} />
                    <Tooltip content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const d = payload[0]?.payload;
                      return <div className="bg-card border rounded-lg shadow-lg p-3 text-xs"><p className="font-semibold mb-1">{d.name}</p><p>Total: <span className="font-medium">{d.total}</span></p><p className="text-emerald-600">Sold: {d.Sold}</p><p className="text-amber-600">In Progress: {d['In Progress']}</p></div>;
                    }} />
                    <Bar dataKey="total" radius={[4, 4, 0, 0]}>
                      {repChartData.map((_, i) => <Cell key={i} fill={BAR_COLORS[i % BAR_COLORS.length]} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </Card>
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-emerald-100"><TrendingUp className="w-4 h-4 text-emerald-600" /></div>
              <h2 className="font-semibold text-sm">Lead → Sold Conversion Rate by Rep</h2>
            </div>
            <div className="p-5">
              {conversionByRepData.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-10 text-muted-foreground">
                  <BarChart2 className="w-10 h-10 mb-2 opacity-30" /><p className="text-sm">No rep data available</p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={Math.max(220, conversionByRepData.length * 44)}>
                  <BarChart data={conversionByRepData} layout="vertical" barCategoryGap="25%">
                    <XAxis type="number" domain={[0, 100]} tickFormatter={v => `${v}%`} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} width={60} />
                    <Tooltip content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const d = payload[0]?.payload;
                      return <div className="bg-card border rounded-lg shadow-lg p-3 text-xs"><p className="font-semibold mb-1">{d.fullName}</p><p className="text-emerald-600 font-bold text-sm">{d.rate}% conversion</p><p className="text-muted-foreground mt-1">{d.sold} sold / {d.total} total leads</p></div>;
                    }} />
                    <Bar dataKey="rate" radius={[0, 4, 4, 0]}>
                      {conversionByRepData.map((entry, i) => <Cell key={i} fill={entry.rate >= 40 ? '#10b981' : entry.rate >= 20 ? '#f59e0b' : '#ef4444'} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
              <div className="flex gap-4 mt-3 flex-wrap">
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" /> ≥ 40% (Strong)</span>
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="w-2.5 h-2.5 rounded-sm bg-amber-400 inline-block" /> 20–39% (Moderate)</span>
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="w-2.5 h-2.5 rounded-sm bg-red-400 inline-block" /> &lt; 20% (Low)</span>
              </div>
            </div>
          </Card>
        </div>
      )}


    </div>
  );
}