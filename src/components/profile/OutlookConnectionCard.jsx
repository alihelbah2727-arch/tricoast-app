import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Mail, Loader2, CheckCircle2, XCircle, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

// Connector id for the workspace-registered Outlook Sales Rep connector.
const OUTLOOK_CONNECTOR_ID = '69fe47d47271a0db3c7ddfda';

/**
 * Lets any role (admin / po_orderer / etc.) connect their own Outlook mailbox to
 * the app-user connector so the "Open in Outlook" action lands a draft in their
 * mailbox for review & send. Without this card there is no UI for non-admin
 * roles to authorize the connector at all.
 */
export default function OutlookConnectionCard() {
  const [status, setStatus] = useState(null); // null = loading, true = connected, false = not
  const [busy, setBusy] = useState(null);     // 'connect' | 'disconnect' | 'refresh'

  const checkStatus = async () => {
    setBusy('refresh');
    try {
      const res = await base44.functions.invoke('getOutlookConnectionStatus', {});
      const data = res?.data || res;
      setStatus(!!data?.connected);
      if (data?.error) throw new Error(data.error);
    } catch (e) {
      setStatus(false);
      console.warn('Outlook connection status check failed:', e?.message || e);
    } finally {
      setBusy(null);
    }
  };

  useEffect(() => { checkStatus(); }, []);

  const handleConnect = async () => {
    if (typeof base44.connectors?.connectAppUser !== 'function') {
      toast.error('Outlook connection is not available for this app. Contact an admin.');
      return;
    }
    setBusy('connect');
    try {
      const redirectUrl = await base44.connectors.connectAppUser(OUTLOOK_CONNECTOR_ID);
      if (!redirectUrl) throw new Error('No redirect URL returned');
      window.location.href = redirectUrl;
    } catch (e) {
      toast.error('Failed to start Outlook connection: ' + (e?.message || e));
      setBusy(null);
    }
  };

  const handleDisconnect = async () => {
    if (typeof base44.connectors?.disconnectAppUser !== 'function') {
      toast.error('Disconnect is not available for this app. Contact an admin.');
      return;
    }
    setBusy('disconnect');
    try {
      await base44.connectors.disconnectAppUser(OUTLOOK_CONNECTOR_ID);
      setStatus(false);
      toast.success('Outlook account disconnected');
    } catch (e) {
      toast.error('Failed to disconnect Outlook: ' + (e?.message || e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="p-5 space-y-3">
      <div className="flex items-center gap-2">
        <div className="p-1.5 rounded-lg bg-blue-50">
          <Mail className="w-4 h-4 text-blue-600" />
        </div>
        <div>
          <h2 className="font-semibold text-sm">Outlook Integration</h2>
          <p className="text-xs text-muted-foreground">
            Connect your account so "Open in Outlook" creates a draft in your mailbox for review before sending.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {status === null ? (
          <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
        ) : status ? (
          <>
            <span className="inline-flex items-center gap-1 text-xs text-emerald-700 bg-emerald-50 px-2 py-1 rounded-full font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" /> Connected
            </span>
            <Button variant="outline" size="sm" onClick={handleDisconnect} disabled={!!busy} className="ml-auto h-8">
              {busy === 'disconnect' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Disconnect'}
            </Button>
          </>
        ) : (
          <>
            <span className="inline-flex items-center gap-1 text-xs text-amber-700 bg-amber-50 px-2 py-1 rounded-full font-medium">
              <XCircle className="w-3.5 h-3.5" /> Not connected
            </span>
            <Button size="sm" onClick={handleConnect} disabled={!!busy} className="ml-auto h-8 gap-2">
              {busy === 'connect' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
              Connect Outlook
            </Button>
          </>
        )}
        <Button
          variant="ghost"
          size="sm"
          onClick={checkStatus}
          disabled={!!busy}
          className="h-8 px-2 text-muted-foreground"
          title="Re-check status"
        >
          {busy === 'refresh' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
        </Button>
      </div>
    </Card>
  );
}