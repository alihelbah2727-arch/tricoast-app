import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { RotateCcw, Plus, DollarSign, Loader2, CheckCircle2, Clock, XCircle } from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';

const REASONS = ['Wrong Item', 'Damaged', 'Excess / Over-ordered', 'Customer Cancelled', 'Other'];

const STATUS_STYLES = {
  Pending:  { variant: 'outline', icon: Clock,         class: 'border-amber-300 text-amber-700 bg-amber-50' },
  Credited: { variant: 'outline', icon: CheckCircle2,  class: 'border-emerald-300 text-emerald-700 bg-emerald-50' },
  Rejected: { variant: 'outline', icon: XCircle,       class: 'border-red-300 text-red-700 bg-red-50' },
};

function LogReturnDialog({ open, onClose, materialOrders, onSuccess }) {
  const { user } = useAuth();
  const [form, setForm] = useState({
    material_order_id: '',
    material_name: '',
    sku: '',
    quantity_returned: 1,
    unit_cost: 0,
    reason: 'Other',
    notes: '',
  });
  const [saving, setSaving] = useState(false);

  const selectedPO = materialOrders.find(po => po.id === form.material_order_id);

  const { data: poMaterials = [] } = useQuery({
    queryKey: ['poMaterials-return', form.material_order_id],
    queryFn: () => base44.entities.MaterialLineItem.filter({ material_order_id: form.material_order_id }),
    enabled: !!form.material_order_id,
  });

  const handleMaterialSelect = (val) => {
    if (val === '__custom__') {
      setForm(f => ({ ...f, material_line_item_id: '', material_name: '', sku: '', unit_cost: 0 }));
    } else {
      const item = poMaterials.find(m => m.id === val);
      if (item) {
        setForm(f => ({
          ...f,
          material_line_item_id: item.id,
          material_name: item.material,
          sku: item.sku || '',
          unit_cost: item.unit_price || item.material_allowance || 0,
        }));
      }
    }
  };

  const handleSubmit = async () => {
    if (!form.material_order_id || !form.material_name || !form.quantity_returned) {
      toast.error('Please fill in all required fields');
      return;
    }
    setSaving(true);
    try {
      await base44.functions.invoke('processReturn', form);
      toast.success('Return logged — finance has been notified for COGS credit');
      onSuccess();
      onClose();
      setForm({ material_order_id: '', material_name: '', sku: '', quantity_returned: 1, unit_cost: 0, reason: 'Other', notes: '' });
    } catch {
      toast.error('Failed to log return');
    } finally {
      setSaving(false);
    }
  };

  const cogsCredit = (parseFloat(form.unit_cost) || 0) * (parseFloat(form.quantity_returned) || 0);

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <RotateCcw className="w-4 h-4 text-primary" /> Log Material Return
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Purchase Order <span className="text-destructive">*</span></Label>
            <Select value={form.material_order_id} onValueChange={val => setForm(f => ({ ...f, material_order_id: val, material_line_item_id: '', material_name: '', sku: '', unit_cost: 0 }))}>
              <SelectTrigger><SelectValue placeholder="Select PO..." /></SelectTrigger>
              <SelectContent>
                {materialOrders.map(po => (
                  <SelectItem key={po.id} value={po.id}>{po.order_number} — {po.customer_name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {form.material_order_id && (
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Select Material from PO</Label>
              <Select onValueChange={handleMaterialSelect}>
                <SelectTrigger><SelectValue placeholder="Pick a line item or enter manually..." /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__custom__">— Enter manually —</SelectItem>
                  {poMaterials.map(m => (
                    <SelectItem key={m.id} value={m.id}>{m.material}{m.sku ? ` (${m.sku})` : ''}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Material Name <span className="text-destructive">*</span></Label>
            <Input value={form.material_name} onChange={e => setForm(f => ({ ...f, material_name: e.target.value }))} placeholder="Material name" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">SKU</Label>
              <Input value={form.sku} onChange={e => setForm(f => ({ ...f, sku: e.target.value }))} placeholder="SKU" />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Qty Returned <span className="text-destructive">*</span></Label>
              <Input type="number" min="1" value={form.quantity_returned} onChange={e => setForm(f => ({ ...f, quantity_returned: parseFloat(e.target.value) || 1 }))} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Unit Cost ($)</Label>
              <Input type="number" min="0" step="0.01" value={form.unit_cost} onChange={e => setForm(f => ({ ...f, unit_cost: parseFloat(e.target.value) || 0 }))} />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Reason</Label>
              <Select value={form.reason} onValueChange={val => setForm(f => ({ ...f, reason: val }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {REASONS.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Notes</Label>
            <Textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} placeholder="Any additional context..." rows={2} />
          </div>

          {cogsCredit > 0 && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200">
              <DollarSign className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="text-sm text-emerald-800 font-medium">COGS Credit: <strong>${cogsCredit.toFixed(2)}</strong></span>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={saving} className="gap-2">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
            {saving ? 'Logging...' : 'Log Return'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function MaterialReturns() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [showDialog, setShowDialog] = useState(false);
  const [filterStatus, setFilterStatus] = useState('All');
  const isFinance = user?.role === 'finance' || user?.role === 'admin' || user?.role === 'contract_admin';

  const { data: returns = [], isLoading } = useQuery({
    queryKey: ['materialReturns'],
    queryFn: () => base44.entities.MaterialReturn.list('-created_date', 500),
  });

  const { data: materialOrders = [] } = useQuery({
    queryKey: ['materialOrders'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 500),
  });

  const filtered = filterStatus === 'All' ? returns : returns.filter(r => r.status === filterStatus);

  const totalPending = returns.filter(r => r.status === 'Pending').reduce((s, r) => s + (r.cogs_credit_amount || 0), 0);
  const totalCredited = returns.filter(r => r.status === 'Credited').reduce((s, r) => s + (r.cogs_credit_amount || 0), 0);

  const markCredited = async (returnId) => {
    await base44.entities.MaterialReturn.update(returnId, {
      status: 'Credited',
      credited_at: new Date().toISOString(),
      credited_by: user?.email,
    });
    queryClient.invalidateQueries({ queryKey: ['materialReturns'] });
    toast.success('COGS credit marked as applied');
  };

  const markRejected = async (returnId) => {
    await base44.entities.MaterialReturn.update(returnId, { status: 'Rejected' });
    queryClient.invalidateQueries({ queryKey: ['materialReturns'] });
    toast.success('Return marked as rejected');
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Material Returns</h2>
          <p className="text-sm text-muted-foreground">Track returned materials and COGS credits back to Tri Coast</p>
        </div>
        <Button className="gap-2" onClick={() => setShowDialog(true)}>
          <Plus className="w-4 h-4" /> Log Return
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Total Returns</p>
          <p className="text-2xl font-bold">{returns.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Pending COGS Credit</p>
          <p className="text-2xl font-bold text-amber-600">${totalPending.toFixed(2)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Credited to Tri Coast</p>
          <p className="text-2xl font-bold text-emerald-600">${totalCredited.toFixed(2)}</p>
        </Card>
      </div>

      {/* Filter */}
      <div className="flex gap-1.5 flex-wrap">
        {['All', 'Pending', 'Credited', 'Rejected'].map(s => (
          <button
            key={s}
            onClick={() => setFilterStatus(s)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${filterStatus === s ? 'bg-secondary text-secondary-foreground shadow-sm' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
          >
            {s} <span className="ml-1 opacity-60">{s === 'All' ? returns.length : returns.filter(r => r.status === s).length}</span>
          </button>
        ))}
      </div>

      {/* Table */}
      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
      ) : filtered.length === 0 ? (
        <Card className="p-10 text-center">
          <RotateCcw className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-muted-foreground text-sm">No returns found</p>
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map(r => {
            const style = STATUS_STYLES[r.status] || STATUS_STYLES.Pending;
            const StatusIcon = style.icon;
            return (
              <Card key={r.id} className="p-4">
                <div className="flex flex-wrap items-start gap-4">
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm">{r.material_name}</span>
                      {r.sku && <span className="text-xs font-mono text-muted-foreground">{r.sku}</span>}
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${style.class}`}>
                        <StatusIcon className="w-3 h-3" /> {r.status}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span>PO: <span className="font-medium text-foreground">{r.order_number}</span></span>
                      <span>Customer: {r.customer_name}</span>
                      <span>Qty: {r.quantity_returned}</span>
                      <span>Unit: ${(r.unit_cost || 0).toFixed(2)}</span>
                      <span className="font-semibold text-foreground">COGS Credit: ${(r.cogs_credit_amount || 0).toFixed(2)}</span>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span>Reason: {r.reason}</span>
                      {r.notes && <span>Notes: {r.notes}</span>}
                      <span>By: {r.initiated_by}</span>
                      <span>{r.created_date ? format(new Date(r.created_date), 'MMM d, yyyy') : ''}</span>
                    </div>
                    {r.status === 'Credited' && r.credited_by && (
                      <p className="text-xs text-emerald-700">Credited by {r.credited_by} on {r.credited_at ? format(new Date(r.credited_at), 'MMM d, yyyy') : '—'}</p>
                    )}
                  </div>
                  {isFinance && r.status === 'Pending' && (
                    <div className="flex gap-2 shrink-0">
                      <Button size="sm" variant="outline" className="gap-1.5 text-emerald-700 border-emerald-300 hover:bg-emerald-50" onClick={() => markCredited(r.id)}>
                        <CheckCircle2 className="w-3.5 h-3.5" /> Mark Credited
                      </Button>
                      <Button size="sm" variant="outline" className="gap-1.5 text-red-600 border-red-300 hover:bg-red-50" onClick={() => markRejected(r.id)}>
                        <XCircle className="w-3.5 h-3.5" /> Reject
                      </Button>
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <LogReturnDialog
        open={showDialog}
        onClose={() => setShowDialog(false)}
        materialOrders={materialOrders}
        onSuccess={() => queryClient.invalidateQueries({ queryKey: ['materialReturns'] })}
      />
    </div>
  );
}