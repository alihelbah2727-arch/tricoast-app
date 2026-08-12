import React, { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Store, ChevronDown, X, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAllUsers } from '@/lib/useAllUsers';

export default function StoreEditForm({ open, onOpenChange, store, onSaved }) {
  const { data: users = [] } = useAllUsers();

  const reps = useMemo(
    () => users
      .filter(u => u.email && (u.role === 'user' || u.role === 'consultant'))
      .sort((a, b) => (a.full_name || '').localeCompare(b.full_name || '')),
    [users]
  );

  const empty = useMemo(() => ({
    store_number: '', store_name: '', district: '', address: '',
    status: 'Active', lead_types: [], rep_emails: [],
  }), []);

  const [form, setForm] = useState(empty);
  const [leadTypeInput, setLeadTypeInput] = useState('');
  const [repPopoverOpen, setRepPopoverOpen] = useState(false);

  // Sync form when dialog opens / store changes
  React.useEffect(() => {
    if (!open) return;
    setForm({
      ...empty,
      store_number: store?.store_number || '',
      store_name: store?.store_name || '',
      district: store?.district || '',
      address: store?.address || '',
      status: store?.status || 'Active',
      lead_types: store?.lead_types || [],
      rep_emails: store?.rep_emails || [],
    });
    setLeadTypeInput('');
    setRepPopoverOpen(false);
  }, [open, store, empty]);

  const set = (k, v) => setForm(p => ({ ...p, [k]: v }));

  const addLeadType = () => {
    const v = leadTypeInput.trim();
    if (!v) return;
    if (form.lead_types.includes(v)) { setLeadTypeInput(''); return; }
    set('lead_types', [...form.lead_types, v]);
    setLeadTypeInput('');
  };
  const removeLeadType = (t) => set('lead_types', form.lead_types.filter(x => x !== t));

  const toggleRep = (email) => {
    set('rep_emails', form.rep_emails.includes(email)
      ? form.rep_emails.filter(e => e !== email)
      : [...form.rep_emails, email]);
  };

  const repName = (email) => reps.find(r => r.email === email)?.full_name || email;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Store className="w-5 h-5 text-primary" />
            {store ? 'Edit Store' : 'Add Store'}
          </DialogTitle>
        </DialogHeader>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Left column */}
          <div className="space-y-3">
            <div>
              <Label className="text-[11px] text-muted-foreground">ID (Store Number) *</Label>
              <Input value={form.store_number} onChange={e => set('store_number', e.target.value)} placeholder="e.g. 7158" />
            </div>
            <div>
              <Label className="text-[11px] text-muted-foreground">District</Label>
              <Input value={form.district} onChange={e => set('district', e.target.value)} placeholder="e.g. 158" />
            </div>
            <div>
              <Label className="text-[11px] text-muted-foreground">Lead Types</Label>
              <div className="flex flex-wrap gap-1.5 items-center rounded-md border border-input bg-transparent px-2 py-1.5 min-h-9">
                {form.lead_types.map(t => (
                  <span key={t} className="inline-flex items-center gap-1 text-xs bg-primary/10 text-primary rounded-full pl-2 pr-1 py-0.5">
                    {t}
                    <button type="button" onClick={() => removeLeadType(t)} className="hover:text-destructive">
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
                <input
                  value={leadTypeInput}
                  onChange={e => setLeadTypeInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addLeadType(); } }}
                  placeholder={form.lead_types.length === 0 ? 'Type a lead type and press Enter…' : 'Add…'}
                  className="flex-1 min-w-[80px] text-xs bg-transparent outline-none"
                />
              </div>
              <p className="text-[10px] text-muted-foreground mt-1">Lead categories this store handles (e.g. Bathroom, Purchase Order, Cancelled PO).</p>
            </div>
            <div>
              <Label className="text-[11px] text-muted-foreground">Address</Label>
              <Textarea value={form.address} onChange={e => set('address', e.target.value)} placeholder="e.g. 2056 Bank St., Ottawa, ON, K1V 7Z8" rows={2} />
            </div>
          </div>

          {/* Right column */}
          <div className="space-y-3">
            <div>
              <Label className="text-[11px] text-muted-foreground">Name *</Label>
              <Input value={form.store_name} onChange={e => set('store_name', e.target.value)} placeholder="e.g. SOUTH KEYS" />
            </div>
            <div>
              <Label className="text-[11px] text-muted-foreground">Status</Label>
              <Select value={form.status} onValueChange={v => set('status', v)}>
                <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Active">Active</SelectItem>
                  <SelectItem value="Inactive">Inactive</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-[11px] text-muted-foreground">Representatives</Label>
              <Popover open={repPopoverOpen} onOpenChange={setRepPopoverOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" role="combobox" className="h-9 w-full justify-between text-sm font-normal">
                    <span className="truncate text-left">
                      {form.rep_emails.length === 0
                        ? 'Select reps…'
                        : form.rep_emails.map(repName).join(', ')}
                    </span>
                    <ChevronDown className="w-4 h-4 opacity-50 shrink-0" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[300px] p-0" align="start" onFocusOutside={(e) => e.preventDefault()}>
                  <div className="flex items-center justify-between border-b px-3 py-2">
                    <span className="text-xs font-medium">{form.rep_emails.length} selected</span>
                    <Button variant="ghost" size="sm" className="h-6 text-xs px-2" onClick={() => set('rep_emails', [])} disabled={!form.rep_emails.length}>Clear</Button>
                  </div>
                  <div className="max-h-64 overflow-y-auto p-1">
                    {reps.length === 0 && <div className="px-2 py-3 text-xs text-muted-foreground">No reps available</div>}
                    {reps.map(r => {
                      const checked = form.rep_emails.includes(r.email);
                      return (
                        <button type="button" key={r.id} onClick={() => toggleRep(r.email)} className={cn("flex w-full items-center gap-2 rounded px-2 py-1.5 cursor-pointer hover:bg-accent text-left", checked && "bg-accent/50")}>
                          <Checkbox checked={checked} className="pointer-events-none" />
                          <span className="text-xs font-medium">{r.full_name || r.email}</span>
                          <span className="text-[11px] text-muted-foreground truncate ml-auto">{r.email}</span>
                        </button>
                      );
                    })}
                  </div>
                </PopoverContent>
              </Popover>
              <p className="text-[10px] text-muted-foreground mt-1">Reps who receive this store's new leads (round-robin by open-lead load).</p>
            </div>
          </div>
        </div>

        <DialogFooter className="mt-2">
          <Button variant="outline" className="text-rose-700 border-rose-200 hover:bg-rose-50" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button
            disabled={!form.store_number.trim() || !form.store_name.trim()}
            onClick={() => onSaved({
              store_number: form.store_number.trim(),
              store_name: form.store_name.trim(),
              district: form.district.trim(),
              address: form.address.trim(),
              status: form.status,
              lead_types: form.lead_types,
              rep_emails: form.rep_emails,
            })}
          >
            {store ? 'Save Changes' : 'Add Store'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}