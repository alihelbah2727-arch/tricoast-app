import React from 'react';
import { Save, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * The Quote Builder's Save action, shared by the top action bar and the sticky
 * summary bar so both run the exact same handler and busy state.
 */
export default function SaveQuoteButton({ saving, label, onClick, tourId, size = 'sm', className = 'gap-1.5' }) {
  return (
    <Button data-tour={tourId} size={size} className={className} onClick={onClick} disabled={saving}>
      {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
      {label}
    </Button>
  );
}