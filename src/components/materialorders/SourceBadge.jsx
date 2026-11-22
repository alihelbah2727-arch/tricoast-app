import React, { useState, useRef, useEffect } from 'react';
import { format } from 'date-fns';
import { base44 } from '@/api/base44Client';
import ETAChangeDialog from '@/components/materialorders/ETAChangeDialog';

const SOURCE_STYLES = {
  Stock:  { bg: 'bg-emerald-50', text: 'text-emerald-700', dot: 'bg-emerald-400' },
  Online: { bg: 'bg-blue-50',    text: 'text-blue-700',    dot: 'bg-blue-400' },
  'N/A':  { bg: 'bg-slate-100',  text: 'text-slate-600',   dot: 'bg-slate-400' },
};

const OPTIONS = ['Stock', 'Online', 'N/A'];

export default function SourceBadge({ source, itemId, eta: initialEta, materialName }) {
  const [value, setValue] = useState(source || 'N/A');
  const [eta, setEta] = useState(initialEta || '');
  const [showEtaInput, setShowEtaInput] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pendingEta, setPendingEta] = useState('');
  const [etaChangeDialog, setEtaChangeDialog] = useState(null);
  const etaInputRef = useRef(null);
  const s = SOURCE_STYLES[value] || SOURCE_STYLES['N/A'];

  useEffect(() => {
    if (showEtaInput && etaInputRef.current) {
      etaInputRef.current.focus();
    }
  }, [showEtaInput]);

  const handleSourceChange = async (e) => {
    const next = e.target.value;
    setValue(next);
    if (next === 'Online') {
      setShowEtaInput(true);
    } else {
      setShowEtaInput(false);
      setSaving(true);
      await base44.entities.MaterialLineItem.update(itemId, { source: next, eta: '' });
      setEta('');
      setSaving(false);
    }
  };

  const handleEtaSubmit = async () => {
    if (!eta.trim()) return;
    // If there's an existing ETA being changed, require a reason
    if (initialEta && initialEta !== eta.trim()) {
      setPendingEta(eta.trim());
      setEtaChangeDialog({ oldEta: initialEta, newEta: eta.trim() });
      setShowEtaInput(false);
      return;
    }
    setSaving(true);
    await base44.entities.MaterialLineItem.update(itemId, { source: 'Online', eta: eta.trim() });
    setShowEtaInput(false);
    setSaving(false);
  };

  const confirmEtaChange = async ({ reason }) => {
    setSaving(true);
    await base44.entities.MaterialLineItem.update(itemId, { source: 'Online', eta: pendingEta, eta_change_reason: reason, reason });
    await base44.functions.invoke('notifyETAChange', { material_id: itemId, old_eta: etaChangeDialog.oldEta, new_eta: pendingEta, reason });
    setEta(pendingEta);
    setEtaChangeDialog(null);
    setPendingEta('');
    setSaving(false);
  };

  const handleEtaKeyDown = (e) => {
    if (e.key === 'Enter') handleEtaSubmit();
    if (e.key === 'Escape') {
      setShowEtaInput(false);
      setValue(source || 'N/A');
    }
  };

  if (showEtaInput) {
    return (
      <div className="flex flex-col items-center gap-1 min-w-[140px]">
        <input
          ref={etaInputRef}
          type="date"
          value={eta}
          onChange={e => setEta(e.target.value)}
          onKeyDown={handleEtaKeyDown}
          className="w-full text-xs border border-blue-300 rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-blue-400"
        />
        <div className="flex gap-1">
          <button
            onClick={handleEtaSubmit}
            disabled={!eta.trim()}
            className="text-xs bg-blue-600 text-white px-2 py-0.5 rounded hover:bg-blue-700 disabled:opacity-50"
          >
            Save
          </button>
          <button
            onClick={() => { setShowEtaInput(false); setValue(source || 'N/A'); }}
            className="text-xs text-muted-foreground hover:text-foreground px-1"
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {etaChangeDialog && (
        <ETAChangeDialog
          open={!!etaChangeDialog}
          onOpenChange={(v) => { if (!v) setEtaChangeDialog(null); }}
          oldEta={etaChangeDialog.oldEta}
          newEta={etaChangeDialog.newEta}
          materialName={materialName || 'this material'}
          onConfirm={confirmEtaChange}
        />
      )}
      <div className="flex flex-col items-center gap-0.5">
        <div className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${s.bg} ${s.text}`}>
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${s.dot} ${saving ? 'animate-pulse' : ''}`} />
          <select
            value={value}
            onChange={handleSourceChange}
            className={`bg-transparent border-none outline-none cursor-pointer text-xs font-medium ${s.text} pr-1`}
          >
            {OPTIONS.map(o => (
              <option key={o} value={o}>{o}</option>
            ))}
          </select>
        </div>
        {value === 'Online' && eta && (
          <button
            onClick={() => setShowEtaInput(true)}
            className="text-xs text-blue-600 hover:underline"
            title="Click to edit delivery date"
          >
            📦 {(() => { try { return format(new Date(eta + 'T00:00:00'), 'MMM d, yyyy'); } catch { return eta; } })()}
          </button>
        )}
        {value === 'Online' && !eta && (
          <button
            onClick={() => setShowEtaInput(true)}
            className="text-xs text-blue-500 hover:underline italic"
          >
            + Add ETA
          </button>
        )}
      </div>
    </>
  );
}