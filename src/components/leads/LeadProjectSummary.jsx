import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FileText, Package, Calendar, CheckCircle, Clock, ExternalLink, Hammer, GitBranch, MapPin, Plus, Loader2 } from 'lucide-react';
import { format } from 'date-fns';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

const STATUS_COLORS = {
  New: 'bg-blue-50 text-blue-700 border-blue-200',
  Pending: 'bg-purple-50 text-purple-700 border-purple-200',
  Sent: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  Sold: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Sold Paid in Full': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Merged: 'bg-slate-50 text-slate-700 border-slate-200',
  Cancelled: 'bg-red-50 text-red-700 border-red-200',
};



function QuoteRow({ quote, materialOrders, onOpenQuote }) {
  const quoteOrder = materialOrders.find(o => o.quote_id === quote.id);
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-2 p-3 bg-muted/30 rounded-lg hover:bg-muted/50 cursor-pointer transition-colors border"
      onClick={() => onOpenQuote(quote)}
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 mb-1">
          <span className="text-sm font-mono font-medium text-primary">
            {quote.status === 'Sold' || quote.status === 'Sold Paid in Full' ? 'Job' : 'Quote'} {quote.quote_number}
          </span>
          <Badge variant="outline" className={`text-xs ${STATUS_COLORS[quote.status] || 'bg-slate-50 text-slate-700'}`}>
            {quote.status}
          </Badge>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span>{quote.renovation_type}</span>
          {quote.site_visit_date && (
            <span className="flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              Site visit: {format(new Date(quote.site_visit_date), 'MMM d, yyyy')}
            </span>
          )}
          {quoteOrder && (
            <span className="flex items-center gap-1">
              <Package className="w-3 h-3" />
              Materials: {quoteOrder.status || 'Draft'}
            </span>
          )}
        </div>
      </div>
      <div className="flex items-center gap-3 shrink-0">
        <p className="text-sm font-semibold">${quote.total?.toLocaleString() || '0'}</p>
        <ExternalLink className="w-3.5 h-3.5 text-muted-foreground" />
      </div>
      {(quote.notes || quote.after_sold_notes) && (
        <div className="mt-2 space-y-1 border-t border-border/50 pt-2">
          {quote.notes && (
            <p className="text-xs text-muted-foreground line-clamp-2"><span className="font-medium text-foreground">Notes:</span> {quote.notes}</p>
          )}
          {quote.after_sold_notes && (
            <p className="text-xs text-muted-foreground line-clamp-2"><span className="font-medium text-foreground">After Sold:</span> {quote.after_sold_notes}</p>
          )}
        </div>
      )}
    </div>
  );
}

export default function LeadProjectSummary({ lead, linkedCustomer, customerQuotes = [], childLeads = [], isParentLead = false, onClose, onOpenQuote }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [creatingQuote, setCreatingQuote] = useState(false);
  // Quotes open in the compact inline panel; fall back to the full editor if
  // no handler is supplied.
  const openQuote = onOpenQuote || ((quote) => navigate(`/quote/${quote.id}`));

  const handleAddQuote = async () => {
    setCreatingQuote(true);
    try {
      const res = await base44.functions.invoke('createQuoteFromLead', { lead_id: lead.id, force: true });
      const quoteId = res?.data?.quote_id || res?.data?.quoteId;
      if (quoteId) {
        queryClient.invalidateQueries({ queryKey: ['customerQuotes'] });
        toast.success('New quote created!');
        if (onClose) onClose();
        navigate(`/quote/${quoteId}`);
      } else {
        toast.error('Failed to create quote.');
      }
    } catch (err) {
      const backendErr = err?.response?.data?.error || err?.data?.error || err?.message;
      const isRateLimit = /rate limit|limit exceeded|traffic volume|429/i.test(String(backendErr));
      toast.error(isRateLimit
        ? 'The system is busy right now — please wait a few seconds and try again.'
        : 'Error creating quote: ' + backendErr);
    } finally {
      setCreatingQuote(false);
    }
  };

  const { data: materialOrders = [] } = useQuery({
    queryKey: ['leadMaterialOrders', customerQuotes.map(q => q.id).join(',')],
    queryFn: async () => {
      if (!customerQuotes || customerQuotes.length === 0) return [];
      // One read for every quote's material orders instead of one read per quote.
      return base44.entities.MaterialOrder.filter({ quote_id: { $in: customerQuotes.map(q => q.id) } });
    },
    enabled: customerQuotes && customerQuotes.length > 0,
  });

  const allQuotes = customerQuotes || [];
  const activeQuotes = allQuotes.filter(q => !['Cancelled', 'Merged'].includes(q.status));
  const signedContracts = allQuotes.filter(q => q.status === 'Sold' && q.customer_signature);
  const pendingQuotes = allQuotes.filter(q => ['New', 'Pending', 'Sent'].includes(q.status));
  const loadingQuotes = false;
  const loadingCustomerQuotes = false;

  if (loadingQuotes || loadingCustomerQuotes) {
    return (
      <div className="flex justify-center py-12">
        <Clock className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (allQuotes.length === 0) {
    return (
      <div className="text-center py-6 sm:py-12 text-muted-foreground">
        <FileText className="w-9 h-9 sm:w-12 sm:h-12 mx-auto mb-2 sm:mb-3 opacity-30" />
        <p className="text-sm">No quotes or projects associated with this lead yet.</p>
        <p className="text-xs mt-1 mb-3 sm:mb-4">Create a quote whenever you're ready — it will be filled in with this lead's details.</p>
        <Button onClick={handleAddQuote} disabled={creatingQuote} className="gap-2 h-11 sm:h-9">
          {creatingQuote ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          {creatingQuote ? 'Creating...' : 'Create Quote'}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-xs font-medium text-muted-foreground flex items-center gap-2">
              <FileText className="w-3.5 h-3.5" /> Total Quotes
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{allQuotes.length}</p>
            <p className="text-xs text-muted-foreground mt-1">{activeQuotes.length} active</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-xs font-medium text-muted-foreground flex items-center gap-2">
              <CheckCircle className="w-3.5 h-3.5 text-emerald-600" /> Signed Contracts
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-emerald-700">{signedContracts.length}</p>
            <p className="text-xs text-muted-foreground mt-1">Ready for scheduling</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-xs font-medium text-muted-foreground flex items-center gap-2">
              <Clock className="w-3.5 h-3.5 text-amber-600" /> Pending
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-amber-700">{pendingQuotes.length}</p>
            <p className="text-xs text-muted-foreground mt-1">Awaiting approval</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-xs font-medium text-muted-foreground flex items-center gap-2">
              <Package className="w-3.5 h-3.5" /> Material Orders
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{materialOrders.length}</p>
            <p className="text-xs text-muted-foreground mt-1">
              {materialOrders.filter(o => o.status === 'Complete').length} complete
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Active Projects — grouped by lead if parent */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Hammer className="w-4 h-4 text-primary" /> Active Projects & Quotes
            {isParentLead && (
              <span className="flex items-center gap-1 text-xs font-normal text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                <GitBranch className="w-3 h-3" /> Parent Lead — {childLeads.length} related project{childLeads.length !== 1 ? 's' : ''}
              </span>
            )}
          </h3>
          <Button size="sm" variant="outline" onClick={handleAddQuote} disabled={creatingQuote} className="gap-1.5 h-7 text-xs">
            {creatingQuote ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            Add Quote
          </Button>
        </div>

        {isParentLead ? (
          <div className="space-y-4">
            {/* This lead's own quotes */}
            {(() => {
              const ownQuotes = activeQuotes.filter(q => q.lead_id === lead.id || (!childLeads.some(cl => cl.id === q.lead_id)));
              return ownQuotes.length > 0 ? (
                <div>
                  <p className="text-xs font-semibold text-muted-foreground mb-2 flex items-center gap-1">
                    <MapPin className="w-3 h-3" /> {lead.address || 'This Project'}
                    <span className="font-normal text-muted-foreground/60">(main lead)</span>
                  </p>
                  <div className="space-y-2">
                    {ownQuotes.map(quote => <QuoteRow key={quote.id} quote={quote} materialOrders={materialOrders} onOpenQuote={openQuote} />)}
                  </div>
                </div>
              ) : null;
            })()}

            {/* Child leads' quotes */}
            {childLeads.map(childLead => {
              const childQuotes = activeQuotes.filter(q => q.lead_id === childLead.id);
              if (!childQuotes.length) return null;
              return (
                <div key={childLead.id}>
                  <p className="text-xs font-semibold text-muted-foreground mb-2 flex items-center gap-1">
                    <GitBranch className="w-3 h-3 text-primary/60" />
                    <MapPin className="w-3 h-3" /> {childLead.address || childLead.customer_name}
                    {childLead.renovation_type && <span className="font-normal text-muted-foreground/60">· {childLead.renovation_type}</span>}
                  </p>
                  <div className="space-y-2 pl-3 border-l-2 border-primary/20">
                    {childQuotes.map(quote => <QuoteRow key={quote.id} quote={quote} materialOrders={materialOrders} onOpenQuote={openQuote} />)}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-2">
            {activeQuotes.map(quote => <QuoteRow key={quote.id} quote={quote} materialOrders={materialOrders} onOpenQuote={openQuote} />)}
          </div>
        )}
      </div>

      {/* Signed Contracts */}
      {signedContracts.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600" /> Signed Contracts
          </h3>
          <div className="space-y-2">
            {signedContracts.map(quote => (
              <div
                key={quote.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3 bg-emerald-50 border border-emerald-100 rounded-lg hover:bg-emerald-100 cursor-pointer transition-colors"
                onClick={() => openQuote(quote)}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-sm font-mono font-medium text-emerald-700">
                      Job {quote.quote_number}
                    </span>
                    <Badge className="text-xs bg-emerald-600 text-white">Signed</Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-emerald-600">
                    <span>{quote.renovation_type}</span>
                    {quote.customer_signature_date && (
                      <span>Signed: {format(new Date(quote.customer_signature_date), 'MMM d, yyyy')}</span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <p className="text-sm font-semibold text-emerald-700">${quote.total?.toLocaleString() || '0'}</p>
                  <ExternalLink className="w-3.5 h-3.5 text-emerald-500" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Material Orders Status */}
      {materialOrders.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
            <Package className="w-4 h-4 text-primary" /> Material Orders
          </h3>
          <div className="space-y-2">
            {materialOrders.map(order => (
              <div
                key={order.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3 bg-muted/30 rounded-lg border"
                onClick={() => navigate(`/material-order/${order.id}`)}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-sm font-medium">{order.order_number || 'Draft Order'}</span>
                    <Badge className="text-xs bg-slate-50 text-slate-700">
                      {order.status || 'Draft'}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span>Quote: {order.quote_id}</span>
                    {order.created_date && (
                      <span>Created: {format(new Date(order.created_date), 'MMM d, yyyy')}</span>
                    )}
                  </div>
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-muted-foreground" />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}