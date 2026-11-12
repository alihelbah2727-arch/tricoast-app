import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { buildTradeScopeHtml } from '@/lib/buildTradeScopeHtml';
import { scopePricingOptions } from '@/lib/installerPricingModes';
import { Button } from '@/components/ui/button';
import { Loader2, Download, ExternalLink, ShieldAlert } from 'lucide-react';

const TRADE_ACCENT = {
  Labour: '#1B2A4A',
  Plumbing: '#1B6CA8',
  Electrical: '#D4AC0D',
  HVAC: '#1B8A4A',
};

function tradeItemsFor(services, trade) {
  return (services || []).filter((s) => {
    const cat = s.service_type || s.category || '';
    if (trade === 'Labour') {
      return !['Plumbing', 'Electrical', 'HVAC'].includes(cat)
        && (s.assigned_scopes?.includes('Labour') || s.scope_labour_prices?.['Labour'] > 0 || s.unit_price > 0);
    }
    return s.assigned_scopes?.includes(trade) || s.scope_labour_prices?.[trade] > 0;
  });
}

export default function InstallerScopeView() {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const frameRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await base44.functions.invoke('getInstallerScope', { token });
        if (!cancelled) setData(res.data);
      } catch (e) {
        if (!cancelled) setError(e?.response?.data?.error || 'This scope link is no longer available.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [token]);

  // A dead link must answer as a real 404 for crawlers.
  useEffect(() => {
    if (loading || !error) return undefined;
    const meta = document.createElement('meta');
    meta.name = 'prerender-status-code';
    meta.content = '404';
    document.head.appendChild(meta);
    return () => { document.head.removeChild(meta); };
  }, [loading, error]);

  const html = useMemo(() => {
    if (!data?.quote) return '';
    const items = tradeItemsFor(data.services, data.trade);
    const pricing = scopePricingOptions(data.pricing_options || data.pricing_mode);
    // "General labour" adds the General Labour scope to a trade document; the
    // Labour scope already is the General Labour scope.
    const generalLabourItems = pricing.includeGeneralLabour && data.trade !== 'Labour'
      ? tradeItemsFor(data.services, 'Labour')
      : [];
    return buildTradeScopeHtml(data.quote, items, data.trade, {
      ...pricing,
      generalLabourItems,
      mgmtFeeEnabled: data.quote.management_fee_enabled ?? false,
      contractor: data.installer_name ? { name: data.installer_name, email: '', phone: '' } : null,
    });
  }, [data]);

  const handleDownload = () => {
    const frame = frameRef.current;
    if (frame?.contentWindow) {
      frame.contentWindow.focus();
      frame.contentWindow.print();
      return;
    }
    const win = window.open('', '_blank');
    if (win) { win.document.write(html); win.document.close(); win.focus(); win.print(); }
  };

  const handleOpenTab = () => {
    const win = window.open('', '_blank');
    if (win) { win.document.write(html); win.document.close(); }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/30">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/30 px-6">
        <div className="max-w-md text-center space-y-3">
          <ShieldAlert className="w-10 h-10 text-muted-foreground mx-auto" />
          <h1 className="text-lg font-semibold text-foreground">Scope link unavailable</h1>
          <p className="text-sm text-muted-foreground">{error || 'This scope link is no longer available.'}</p>
        </div>
      </div>
    );
  }

  const accent = TRADE_ACCENT[data.trade] || '#1B2A4A';

  return (
    <div className="min-h-screen bg-muted/30 flex flex-col">
      <header className="bg-white border-b border-border sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 py-3 flex flex-wrap items-center gap-3">
          <div className="min-w-0">
            <div className="text-sm font-bold text-foreground leading-tight">
              <span style={{ color: '#F26522' }}>Tri Coast</span> Renovations
            </div>
            <div className="text-xs text-muted-foreground truncate">
              {data.trade} Scope of Work · {data.quote?.quote_number}
              {data.installer_name ? ` · Issued to ${data.installer_name}` : ''}
            </div>
          </div>
          <span
            className="text-xs font-semibold px-2.5 py-1 rounded-full text-white"
            style={{ backgroundColor: accent }}
          >
            {data.trade}
          </span>
          <div className="ml-auto flex items-center gap-2">
            <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={handleOpenTab}>
              <ExternalLink className="w-3.5 h-3.5" /> Open in new tab
            </Button>
            <Button size="sm" className="gap-1.5 text-xs" onClick={handleDownload}>
              <Download className="w-3.5 h-3.5" /> Download PDF
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto p-4">
        <div className="bg-white rounded-xl border border-border overflow-hidden shadow-sm">
          <iframe
            ref={frameRef}
            srcDoc={html}
            title={`${data.trade} Scope of Work`}
            className="w-full"
            style={{ height: '78vh', minHeight: 520 }}
          />
        </div>
        <p className="text-xs text-muted-foreground text-center mt-3">
          Issued by {data.subcontractor_name || 'your subcontractor'} · Download PDF opens your print dialog, where you can save the document.
        </p>
      </main>
    </div>
  );
}