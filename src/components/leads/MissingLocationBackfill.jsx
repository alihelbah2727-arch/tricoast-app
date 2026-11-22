import React, { useEffect, useMemo, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { MapPin, ChevronDown, ChevronUp, Loader2, Check, Sparkles, AlertTriangle } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

const isBlank = (v) => !v || !String(v).trim();

function BackfillRow({ lead, suggestion, onSaved }) {
  const [city, setCity] = useState(lead.city || '');
  const [postal, setPostal] = useState(lead.postal_code || '');
  const [saving, setSaving] = useState(false);

  const needCity = isBlank(lead.city);
  const needPostal = isBlank(lead.postal_code);
  const ready = (!needCity || city.trim()) && (!needPostal || postal.trim());

  // When a bulk-fill suggestion arrives for this row, drop it into the inputs
  // so the user can review/edit before saving. Never overwrite a populated field.
  useEffect(() => {
    if (!suggestion) return;
    if (needCity && suggestion.city) setCity(suggestion.city);
    if (needPostal && suggestion.postal_code) setPostal(suggestion.postal_code);
  }, [suggestion]);

  const save = async () => {
    setSaving(true);
    // Only fill fields that are currently blank — never overwrite populated values.
    const update = {};
    if (needCity) update.city = city.trim();
    if (needPostal) update.postal_code = postal.trim();
    await base44.entities.Lead.update(lead.id, update);
    setSaving(false);
    onSaved(lead.id, update);
  };

  const showLowConfidence = suggestion && suggestion.confidence === 'low' && suggestion.status !== 'found';

  return (
    <div className="flex flex-col md:flex-row md:items-center gap-2 px-4 py-2.5">
      <div className="min-w-0 md:w-1/3">
        <p className="text-sm font-medium truncate">{lead.customer_name}</p>
        <p className="text-xs text-muted-foreground truncate">{lead.address || 'No address'}{lead.region ? ` · ${lead.region}` : ''}</p>
      </div>
      <div className="flex flex-1 gap-2">
        <Input
          className="h-8"
          placeholder="City"
          value={city}
          disabled={!needCity}
          onChange={e => setCity(e.target.value)}
        />
        <Input
          className="h-8"
          placeholder="A1A 1A1"
          value={postal}
          disabled={!needPostal}
          onChange={e => setPostal(e.target.value.toUpperCase())}
        />
        <Button size="sm" className="h-8 gap-1.5" disabled={!ready || saving} onClick={save}>
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
          Save
        </Button>
      </div>
      {showLowConfidence && (
        <p className="md:hidden text-xs text-amber-600 flex items-center gap-1">
          <AlertTriangle className="w-3 h-3" /> Couldn't auto-match — enter manually.
        </p>
      )}
    </div>
  );
}

export default function MissingLocationBackfill({ leads = [], onUpdated }) {
  const [expanded, setExpanded] = useState(false);
  const [savedIds, setSavedIds] = useState(new Set());
  const [bulkLoading, setBulkLoading] = useState(false);
  const [bulkProgress, setBulkProgress] = useState({ done: 0, total: 0 });
  const [suggestions, setSuggestions] = useState({});
  const [bulkError, setBulkError] = useState('');

  const missing = useMemo(
    () => leads.filter(l => (isBlank(l.city) || isBlank(l.postal_code)) && !savedIds.has(l.id)),
    [leads, savedIds]
  );

  if (missing.length === 0) return null;

  const handleSaved = (id, update) => {
    setSavedIds(prev => new Set(prev).add(id));
    setSuggestions(prev => { const n = { ...prev }; delete n[id]; return n; });
    onUpdated?.(id, update);
  };

  const runBulkFill = async () => {
    setBulkError('');
    setBulkLoading(true);
    // Cap at 8 per batch — Nominatim allows ~1 request/sec, so a larger batch
    // would exceed the backend function timeout. The user can click again for more.
    const candidates = missing.slice(0, 8).filter(l => (l.address || '').trim());
    setBulkProgress({ done: 0, total: candidates.length });
    try {
      const res = await base44.functions.invoke('bulkFillLeadLocations', {
        leads: candidates.map(l => ({ id: l.id, address: l.address, region: l.region, city: l.city, postal_code: l.postal_code })),
      });
      const rows = res?.data?.results || res?.results || [];
      const map = {};
      rows.forEach(r => { if (r?.leadId) map[r.leadId] = r; });
      setSuggestions(map);
    } catch (e) {
      setBulkError('Lookup failed. You can still fill each lead manually.');
    } finally {
      setBulkLoading(false);
      setBulkProgress({ done: 0, total: 0 });
    }
  };

  const saveAllSuggestions = async () => {
    const toSave = missing
      .filter(l => suggestions[l.id]?.status === 'found')
      .map(l => ({ lead: l, s: suggestions[l.id] }));
    if (toSave.length === 0) return;
    setBulkLoading(true);
    for (const { lead, s } of toSave) {
      const update = {};
      if (isBlank(lead.city) && s.city) update.city = s.city;
      if (isBlank(lead.postal_code) && s.postal_code) update.postal_code = s.postal_code;
      if (Object.keys(update).length) {
        try {
          await base44.entities.Lead.update(lead.id, update);
          setSavedIds(prev => new Set(prev).add(lead.id));
          onUpdated?.(lead.id, update);
        } catch (e) { /* keep row for manual save */ }
      }
    }
    setSuggestions({});
    setBulkLoading(false);
  };

  const foundCount = missing.filter(l => suggestions[l.id]?.status === 'found').length;
  const notFoundCount = missing.filter(l => suggestions[l.id] && suggestions[l.id]?.status !== 'found').length;

  return (
    <Card className="mb-6 border-amber-200 bg-amber-50/50 overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded(v => !v)}
        className="w-full flex items-center gap-3 px-4 py-3 text-left"
      >
        <MapPin className="w-4 h-4 text-amber-600 shrink-0" />
        <div className="flex-1">
          <p className="text-sm font-semibold text-amber-800">
            {missing.length} lead{missing.length !== 1 ? 's' : ''} missing city or postal code
          </p>
          <p className="text-xs text-amber-700">Fill in the missing details. Existing values are never overwritten.</p>
        </div>
        {expanded ? <ChevronUp className="w-4 h-4 text-amber-700" /> : <ChevronDown className="w-4 h-4 text-amber-700" />}
      </button>
      {expanded && (
        <div className="border-t border-amber-200 bg-card">
          <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 border-b border-amber-100 bg-amber-50/30">
            <Button size="sm" variant="outline" className="h-8 gap-1.5" disabled={bulkLoading} onClick={runBulkFill}>
              {bulkLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              {bulkLoading ? `Looking up… ${bulkProgress.done}/${bulkProgress.total}` : 'Bulk fill from address'}
            </Button>
            {foundCount > 0 && (
              <Button size="sm" className="h-8 gap-1.5" disabled={bulkLoading} onClick={saveAllSuggestions}>
                <Check className="w-3.5 h-3.5" />
                Save {foundCount} suggested
              </Button>
            )}
            {notFoundCount > 0 && (
              <span className="text-xs text-amber-700 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" /> {notFoundCount} need manual entry
              </span>
            )}
            {bulkError && <span className="text-xs text-red-600">{bulkError}</span>}
            <span className="text-xs text-muted-foreground ml-auto">Looks up city & postal from the address. Review before saving.</span>
          </div>
          <div className="divide-y max-h-80 overflow-y-auto">
            {missing.slice(0, 50).map(l => (
              <BackfillRow key={l.id} lead={l} suggestion={suggestions[l.id]} onSaved={handleSaved} />
            ))}
            {missing.length > 50 && (
              <p className="text-xs text-muted-foreground text-center py-2">Showing first 50 of {missing.length}.</p>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}