import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Lightbulb, Check, X, ChevronDown, ChevronRight, Loader2, Inbox } from 'lucide-react';
import { toast } from 'sonner';

const COST_COMPONENTS = [
  { field: 'labour', label: 'Labour', descField: 'labour_description' },
  { field: 'plumbing', label: 'Plumbing', descField: 'plumbing_description' },
  { field: 'electrical', label: 'Electrical', descField: 'electrical_description' },
  { field: 'hvac', label: 'HVAC', descField: 'hvac_description' },
];
// Canonical regions (Customer.entity enum) merged at render time with any
// extra regions already present in the catalog.
const CANONICAL_REGIONS = ['Ontario', 'British Columbia', 'Calgary', 'Edmonton'];
// Common renovation types used as a baseline; merged with catalog-derived ones.
const CANONICAL_RENO_TYPES = [
  '2 Piece Bathroom',
  '3 Piece Bathroom',
  '4 Piece Bathroom',
  '5 Piece Bathroom',
  'Full Bathroom',
  'Kitchen',
  'Basement',
  'Laundry Room',
  'Powder Room',
  'Whole Home',
];

const STATUS_STYLES = {
  pending: 'bg-amber-100 text-amber-700',
  approved: 'bg-emerald-100 text-emerald-700',
  rejected: 'bg-red-100 text-red-700',
};

export default function ServiceCatalogSuggestionsPanel() {
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState(true);
  const [showReviewed, setShowReviewed] = useState(false);
  const [reviewingId, setReviewingId] = useState(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [pendingDecision, setPendingDecision] = useState(null);
  const [placement, setPlacement] = useState({});

  // Existing renovation types + regions in the catalog, so the admin can place the
  // new entry alongside its siblings (and free-type a new one if needed).
  const { data: catalog = [] } = useQuery({
    queryKey: ['servicesEntity'],
    queryFn: async () => {
      const all = [];
      let skip = 0;
      const pageSize = 5000;
      while (true) {
        const batch = await base44.entities.Services.list('-created_date', pageSize, skip);
        all.push(...batch);
        if (batch.length < pageSize) break;
        skip += pageSize;
      }
      return all;
    },
  });
  const renoTypeOptions = useMemo(
    () => [...new Set(catalog.map(c => c.renovation_type).filter(Boolean))].sort(),
    [catalog],
  );
  const allRenoTypeOptions = useMemo(
    () => [...new Set([...CANONICAL_RENO_TYPES, ...renoTypeOptions])].sort(),
    [renoTypeOptions],
  );
  // Service titles/categories already in the catalog (the `title` field) — these
  // Service titles/categories already in the catalog (the `title` field) — these
  // are the actual "Services" the new line item joins, not the trades.
  const serviceTitleOptions = useMemo(
    () => [...new Set(catalog.map(c => c.title).filter(Boolean))].sort(),
    [catalog],
  );
  const regionOptions = useMemo(
    () => [...new Set(catalog.map(c => c.region).filter(Boolean))].sort(),
    [catalog],
  );
  const allRegionOptions = useMemo(
    () => [...new Set([...CANONICAL_REGIONS, ...regionOptions])].sort(),
    [regionOptions],
  );

  const { data: suggestions = [], isLoading } = useQuery({
    queryKey: ['serviceCatalogSuggestions'],
    queryFn: async () => {
      const all = [];
      let skip = 0;
      const pageSize = 5000;
      while (true) {
        const batch = await base44.entities.ServiceCatalogSuggestion.list('-created_date', pageSize, skip);
        all.push(...batch);
        if (batch.length < pageSize) break;
        skip += pageSize;
      }
      return all;
    },
  });

  const pending = suggestions.filter(s => s.status === 'pending');
  const reviewed = suggestions.filter(s => s.status !== 'pending');

  const reviewMutation = useMutation({
    mutationFn: async ({ suggestion_id, decision, notes, placement }) => {
      const res = await base44.functions.invoke('reviewServiceCatalogSuggestion', {
        suggestion_id, decision, notes,
        ...(decision === 'approve' ? { placement } : {}),
      });
      return res.data;
    },
    onSuccess: () => {
      toast.success('Suggestion reviewed.');
      queryClient.invalidateQueries({ queryKey: ['serviceCatalogSuggestions'] });
      queryClient.invalidateQueries({ queryKey: ['servicesEntity'] });
      setReviewingId(null);
      setReviewNotes('');
      setPendingDecision(null);
      setPlacement({});
    },
    onError: (err) => {
      toast.error(err?.message || 'Failed to review suggestion.');
      setReviewingId(null);
      setPendingDecision(null);
      setPlacement({});
    },
  });

  const startReview = (s, decision) => {
    setReviewingId(s.id);
    setPendingDecision(decision);
    setReviewNotes(s.admin_notes || '');
    // Pre-fill placement from the suggestion snapshot where available.
    setPlacement({
      line_item: s.line_item || '',
      description: s.description || '',
      renovation_types: s.renovation_type ? [s.renovation_type] : [],
      all_renovation_types: false,
      service_type: '',
      regions: s.region ? [s.region] : [],
      all_regions: false,
      unit_price: 0,
      labour: 0,
      plumbing: 0,
      electrical: 0,
      hvac: 0,
      labour_description: '',
      plumbing_description: '',
      electrical_description: '',
      hvac_description: '',
    });
  };

  const updatePlacement = (key, value) =>
    setPlacement(p => ({ ...p, [key]: value }));

  const confirmReview = (suggestion) => {
    reviewMutation.mutate({
      suggestion_id: suggestion.id,
      decision: pendingDecision,
      notes: reviewNotes,
      placement: pendingDecision === 'approve' ? placement : undefined,
    });
  };

  const pendingCount = pending.length;

  return (
    <Card className="p-5">
      <button
        type="button"
        className="w-full flex items-center gap-2 text-left"
        onClick={() => setExpanded(v => !v)}
      >
        <div className="p-1.5 rounded-lg bg-primary/10">
          <Lightbulb className="w-4 h-4 text-primary" />
        </div>
        <div className="flex-1">
          <h3 className="text-sm font-semibold">Line Item Suggestions</h3>
          <p className="text-xs text-muted-foreground">Suggestions submitted by consultants from the Quote Builder.</p>
        </div>
        {pendingCount > 0 && (
          <Badge className="bg-amber-100 text-amber-700 hover:bg-amber-100">{pendingCount} pending</Badge>
        )}
        {expanded ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
      </button>

      {expanded && (
        <div className="mt-4 space-y-3">
          {isLoading ? (
            <div className="flex justify-center py-6">
              <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
            </div>
          ) : pending.length === 0 && reviewed.length === 0 ? (
            <div className="text-center py-6 text-sm text-muted-foreground flex flex-col items-center gap-2">
              <Inbox className="w-8 h-8 opacity-40" />
              No suggestions yet.
            </div>
          ) : (
            <>
              {pending.map(s => (
                <div key={s.id} className="rounded-lg border border-amber-200 bg-amber-50/40 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium text-sm truncate">{s.line_item}</span>
                        <Badge className={STATUS_STYLES.pending}>pending</Badge>
                      </div>
                      {s.description && <p className="text-xs text-muted-foreground mt-1">{s.description}</p>}
                      <div className="text-xs text-muted-foreground mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5">
                        <span>by {s.submitted_by_name || s.submitted_by_email || '—'}</span>
                        {s.renovation_type && <span>· {s.renovation_type}</span>}
                        {s.region && <span>· {s.region}</span>}
                        {s.quote_number && <span>· {s.quote_number}</span>}
                      </div>
                    </div>
                    {reviewingId !== s.id && (
                      <div className="flex gap-2 shrink-0">
                        <Button size="sm" variant="outline" className="h-8 gap-1.5 border-emerald-300 text-emerald-700 hover:bg-emerald-50" onClick={() => startReview(s, 'approve')}>
                          <Check className="w-3.5 h-3.5" /> Approve
                        </Button>
                        <Button size="sm" variant="outline" className="h-8 gap-1.5 border-red-300 text-red-700 hover:bg-red-50" onClick={() => startReview(s, 'reject')}>
                          <X className="w-3.5 h-3.5" /> Reject
                        </Button>
                      </div>
                    )}
                  </div>
                  {reviewingId === s.id && (
                    <div className="mt-3 space-y-3 border-t border-amber-200 pt-3">
                      {pendingDecision === 'approve' && (
                        <div className="space-y-3 bg-white rounded-md p-3 border border-border/60">
                          <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Catalog placement</div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-1">
                              <Label className="text-xs">Line item name</Label>
                              <Input
                                className="h-8 text-sm bg-white"
                                value={placement.line_item || ''}
                                onChange={e => updatePlacement('line_item', e.target.value)}
                                placeholder="Line item name"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-xs">Description</Label>
                              <Input
                                className="h-8 text-sm bg-white"
                                value={placement.description || ''}
                                onChange={e => updatePlacement('description', e.target.value)}
                                placeholder="Short description"
                              />
                            </div>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Service</Label>
                            <Input
                              list="service-title-options"
                              className="h-8 text-sm bg-white"
                              value={placement.service_type || ''}
                              onChange={e => updatePlacement('service_type', e.target.value)}
                              placeholder="Select or type a service"
                            />
                            <datalist id="service-title-options">
                              {serviceTitleOptions.map(st => <option key={st} value={st} />)}
                            </datalist>
                          </div>
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                              <Label className="text-xs">Renovation types</Label>
                              <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
                                <Checkbox
                                  checked={!!placement.all_renovation_types}
                                  onCheckedChange={v => {
                                    updatePlacement('all_renovation_types', !!v);
                                    if (v) updatePlacement('renovation_types', allRenoTypeOptions);
                                  }}
                                />
                                All renovation types
                              </label>
                            </div>
                            <div className="flex flex-wrap gap-x-4 gap-y-2 pt-0.5">
                              {allRenoTypeOptions.map(rt => {
                                const checked = placement.all_renovation_types || (placement.renovation_types || []).includes(rt);
                                return (
                                  <label key={rt} className="flex items-center gap-1.5 text-xs cursor-pointer select-none">
                                    <Checkbox
                                      checked={checked}
                                      disabled={!!placement.all_renovation_types}
                                      onCheckedChange={v => {
                                        const set = new Set(placement.renovation_types || []);
                                        if (v) set.add(rt); else set.delete(rt);
                                        updatePlacement('renovation_types', [...set].sort());
                                      }}
                                    />
                                    {rt}
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                              <Label className="text-xs">Regions</Label>
                              <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
                                <Checkbox
                                  checked={!!placement.all_regions}
                                  onCheckedChange={v => {
                                    updatePlacement('all_regions', !!v);
                                    if (v) updatePlacement('regions', allRegionOptions);
                                  }}
                                />
                                All regions
                              </label>
                            </div>
                            <div className="flex flex-wrap gap-x-4 gap-y-2 pt-0.5">
                              {allRegionOptions.map(r => {
                                const checked = placement.all_regions || (placement.regions || []).includes(r);
                                return (
                                  <label key={r} className="flex items-center gap-1.5 text-xs cursor-pointer select-none">
                                    <Checkbox
                                      checked={checked}
                                      disabled={!!placement.all_regions}
                                      onCheckedChange={v => {
                                        const set = new Set(placement.regions || []);
                                        if (v) set.add(r); else set.delete(r);
                                        updatePlacement('regions', [...set].sort());
                                      }}
                                    />
                                    {r}
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                            <div className="space-y-1">
                              <Label className="text-xs">Unit price</Label>
                              <Input type="number" className="h-8 text-sm bg-white" value={placement.unit_price ?? 0} onChange={e => updatePlacement('unit_price', parseFloat(e.target.value) || 0)} />
                            </div>
                            {COST_COMPONENTS.map(c => (
                              <div key={c.field} className="space-y-1">
                                <Label className="text-xs">{c.label} ($)</Label>
                                <Input type="number" className="h-8 text-sm bg-white" value={placement[c.field] ?? 0} onChange={e => updatePlacement(c.field, parseFloat(e.target.value) || 0)} />
                              </div>
                            ))}
                          </div>
                          <div className="space-y-1.5">
                            <Label className="text-xs">Trade descriptions</Label>
                            <p className="text-xs text-muted-foreground -mt-0.5">Work descriptions carried onto the new catalog entry for each trade.</p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              {COST_COMPONENTS.map(c => (
                                <div key={c.descField} className="space-y-1">
                                  <Label className="text-xs text-muted-foreground">{c.label}</Label>
                                  <Textarea
                                    className="text-sm bg-white min-h-[60px] resize-y"
                                    value={placement[c.descField] || ''}
                                    onChange={e => updatePlacement(c.descField, e.target.value)}
                                    placeholder={`${c.label} work description`}
                                    rows={2}
                                  />
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}
                      <Textarea
                        value={reviewNotes}
                        onChange={e => setReviewNotes(e.target.value)}
                        placeholder={`Notes for the consultant (optional) — included in the ${pendingDecision === 'approve' ? 'approval' : 'rejection'} email...`}
                        rows={2}
                        className="text-sm bg-white"
                      />
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="ghost" onClick={() => { setReviewingId(null); setPendingDecision(null); setReviewNotes(''); setPlacement({}); }} disabled={reviewMutation.isPending}>
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          variant={pendingDecision === 'approve' ? 'default' : 'destructive'}
                          onClick={() => confirmReview(s)}
                          disabled={reviewMutation.isPending}
                          className="gap-1.5"
                        >
                          {reviewMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : (pendingDecision === 'approve' ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />)}
                          Confirm {pendingDecision === 'approve' ? 'Approve' : 'Reject'}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {reviewed.length > 0 && (
                <div>
                  <button
                    type="button"
                    className="w-full flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground mt-2"
                    onClick={() => setShowReviewed(v => !v)}
                  >
                    {showReviewed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    Reviewed history ({reviewed.length})
                  </button>
                  {showReviewed && (
                    <div className="mt-2 space-y-2">
                      {reviewed.map(s => (
                        <div key={s.id} className="rounded-lg border border-border/60 bg-muted/20 p-3">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-medium text-sm truncate">{s.line_item}</span>
                            <Badge className={STATUS_STYLES[s.status]}>{s.status}</Badge>
                          </div>
                          {s.description && <p className="text-xs text-muted-foreground mt-1">{s.description}</p>}
                          {s.admin_notes && <p className="text-xs mt-1.5 italic text-muted-foreground">Admin notes: {s.admin_notes}</p>}
                          <div className="text-xs text-muted-foreground mt-1.5 flex flex-wrap gap-x-2">
                            <span>by {s.submitted_by_name || s.submitted_by_email || '—'}</span>
                            {s.reviewed_by_email && <span>· reviewed by {s.reviewed_by_email}</span>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </Card>
  );
}