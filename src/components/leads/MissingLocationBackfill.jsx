import React, { useMemo, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { MapPin, ChevronDown, ChevronUp, Loader2, Check } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

const isBlank = (v) => !v || !String(v).trim();

function BackfillRow({ lead, onSaved }) {
  const [city, setCity] = useState(lead.city || '');
  const [postal, setPostal] = useState(lead.postal_code || '');
  const [saving, setSaving] = useState(false);

  const needCity = isBlank(lead.city);
  const needPostal = isBlank(lead.postal_code);
  const ready = (!needCity || city.trim()) && (!needPostal || postal.trim());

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
    </div>
  );
}

export default function MissingLocationBackfill({ leads = [], onUpdated }) {
  const [expanded, setExpanded] = useState(false);
  const [savedIds, setSavedIds] = useState(new Set());

  const missing = useMemo(
    () => leads.filter(l => (isBlank(l.city) || isBlank(l.postal_code)) && !savedIds.has(l.id)),
    [leads, savedIds]
  );

  if (missing.length === 0) return null;

  const handleSaved = (id, update) => {
    // Hide the row once both fields are present
    setSavedIds(prev => new Set(prev).add(id));
    onUpdated?.(id, update);
  };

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
        <div className="border-t border-amber-200 bg-card divide-y max-h-80 overflow-y-auto">
          {missing.slice(0, 50).map(l => (
            <BackfillRow key={l.id} lead={l} onSaved={handleSaved} />
          ))}
          {missing.length > 50 && (
            <p className="text-xs text-muted-foreground text-center py-2">Showing first 50 — complete these to see more.</p>
          )}
        </div>
      )}
    </Card>
  );
}