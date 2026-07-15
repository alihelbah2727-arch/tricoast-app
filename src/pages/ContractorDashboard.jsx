import React, { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { Wrench, MapPin, Calendar, User, CheckCircle2, Clock, AlertCircle, Package, Camera, Loader2, ExternalLink, Trash2, BarChart3, FileText, Download } from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import ContractorAvailability from '@/components/contractors/ContractorAvailability';
import InstallerAssignPicker from '@/components/contractors/InstallerAssignPicker';

const SCOPE_COLORS = {
  Labour: { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200', dot: 'bg-amber-500' },
  Plumbing: { bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200', dot: 'bg-blue-500' },
  Electrical: { bg: 'bg-yellow-50', text: 'text-yellow-700', border: 'border-yellow-200', dot: 'bg-yellow-500' },
  HVAC: { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200', dot: 'bg-emerald-500' },
};

const STATUS_CONFIG = {
  'Sold': { icon: CheckCircle2, color: 'text-emerald-600', bg: 'bg-emerald-50', label: 'Sold' },
  'Sold Paid in Full': { icon: CheckCircle2, color: 'text-emerald-700', bg: 'bg-emerald-50', label: 'Paid in Full' },
  'Ready for Scheduling': { icon: Clock, color: 'text-blue-600', bg: 'bg-blue-50', label: 'Ready for Scheduling' },
  'In-progress': { icon: Clock, color: 'text-amber-600', bg: 'bg-amber-50', label: 'In Progress' },
  'Sent': { icon: AlertCircle, color: 'text-slate-600', bg: 'bg-slate-50', label: 'Sent' },
};

export default function ContractorDashboard() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState('work'); // 'work', 'scopes', or 'availability'

  // Resolve the subcontractor company this user belongs to
  const { data: resolvedSubcontractor } = useQuery({
    queryKey: ['subcontractor-for-user', user?.email, user?.full_name],
    queryFn: async () => {
      const all = await base44.entities.Subcontractor.list('name', 500);
      // Match by company name, installer_email, or any contact/installer email
      let found = all.find(s => s.name === user?.full_name);
      if (!found && user?.email) {
        found = all.find(s =>
          s.installer_email === user.email ||
          (s.installers || []).some(i => i.email === user.email) ||
          (s.contacts || []).some(c => c.email === user.email)
        );
      }
      return found || null;
    },
    enabled: !!(user?.full_name || user?.email),
    staleTime: 5 * 60 * 1000,
  });

  // The name to search for on service line items — prefer the company name
  const contractorLookupName = resolvedSubcontractor?.name || user?.full_name;

  // Fetch all service line items assigned to this contractor
  const { data: assignedItems = [], isLoading: loadingItems } = useQuery({
    queryKey: ['contractorItems', contractorLookupName],
    queryFn: () => base44.entities.ServiceLineItem.filter({ assigned_contractor_name: contractorLookupName }),
    enabled: !!contractorLookupName,
  });

  // Get unique quote IDs
  const quoteIds = [...new Set(assignedItems.map(i => i.quote_id).filter(Boolean))];

  // Fetch quote details for each unique quote
  const { data: quotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['contractorQuotes', quoteIds.join(',')],
    queryFn: () => Promise.all(quoteIds.map(qid => base44.entities.Quote.filter({ id: qid }).then(r => r[0]))),
    enabled: quoteIds.length > 0,
  });

  // Fetch material line items for all assigned quotes
  const { data: allMaterials = [], isLoading: loadingMaterials } = useQuery({
    queryKey: ['contractorMaterials', quoteIds.join(',')],
    queryFn: () => Promise.all(quoteIds.map(qid => base44.entities.MaterialLineItem.filter({ quote_id: qid }))).then(results => results.flat()),
    enabled: quoteIds.length > 0,
  });

  const handleMaterialReceived = async (materialId, checked) => {
    await base44.entities.MaterialLineItem.update(materialId, { received_on_site: checked });
    queryClient.invalidateQueries({ queryKey: ['contractorMaterials', quoteIds.join(',')] });
  };

  // Fetch contractor-uploaded photos (attachments tagged as Photo)
  const { data: allAttachments = [] } = useQuery({
    queryKey: ['contractorAttachments', quoteIds.join(',')],
    queryFn: () => Promise.all(quoteIds.map(qid => base44.entities.QuoteAttachment.filter({ quote_id: qid, attachment_type: 'Photo' }))).then(r => r.flat()),
    enabled: quoteIds.length > 0,
  });

  // Fetch scope emails sent to this subcontractor
  const subcontractorEmails = resolvedSubcontractor
    ? [
        resolvedSubcontractor.email,
        resolvedSubcontractor.installer_email,
        ...(resolvedSubcontractor.contacts || []).map(c => c.email),
      ].filter(Boolean)
    : user?.email ? [user.email] : [];

  const { data: scopeLogs = [] } = useQuery({
    queryKey: ['scope-logs-for-contractor', subcontractorEmails.join(',')],
    queryFn: async () => {
      const results = await Promise.all(
        subcontractorEmails.map(email =>
          base44.entities.EmailLog.filter({ type: 'scope', recipient_email: email }, '-created_date', 50)
        )
      );
      // Deduplicate by id
      const seen = new Set();
      return results.flat().filter(l => { if (seen.has(l.id)) return false; seen.add(l.id); return true; })
        .sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
    },
    enabled: subcontractorEmails.length > 0,
  });

  const [uploadingQuoteId, setUploadingQuoteId] = useState(null);

  const handlePhotoUpload = async (quoteId, files) => {
    if (!files.length) return;
    setUploadingQuoteId(quoteId);
    for (const file of Array.from(files)) {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      await base44.entities.QuoteAttachment.create({
        quote_id: quoteId,
        file_name: file.name,
        file_url,
        file_type: file.type,
        file_size: file.size,
        attachment_type: 'Photo',
        trade: 'General',
      });
    }
    queryClient.invalidateQueries({ queryKey: ['contractorAttachments', quoteIds.join(',')] });
    setUploadingQuoteId(null);
    toast.success('Photo(s) uploaded successfully');
  };

  const handleDeletePhoto = async (attachmentId) => {
    await base44.entities.QuoteAttachment.delete(attachmentId);
    queryClient.invalidateQueries({ queryKey: ['contractorAttachments', quoteIds.join(',')] });
    toast.success('Photo removed');
  };

  const quotesMap = Object.fromEntries(quotes.filter(Boolean).map(q => [q.id, q]));

  // Group items by quote
  const groupedByQuote = quoteIds.map(qid => ({
    quote: quotesMap[qid],
    items: assignedItems.filter(i => i.quote_id === qid),
  })).filter(g => g.quote);

  const isLoading = loadingItems || loadingQuotes || loadingMaterials;

  if (isLoading) {
    return (
      <div className="flex justify-center items-center py-20">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header with Tabs */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10">
            {activeTab === 'work' ? <Wrench className="w-5 h-5 text-primary" /> : activeTab === 'scopes' ? <FileText className="w-5 h-5 text-primary" /> : <BarChart3 className="w-5 h-5 text-primary" />}
          </div>
          <div>
            <h1 className="text-xl font-bold">{activeTab === 'work' ? 'My Assigned Work' : activeTab === 'scopes' ? 'My Scope Documents' : 'Trade Availability'}</h1>
            <p className="text-sm text-muted-foreground">
              {user?.trade ? `Trade: ${user.trade}` : ''} · {activeTab === 'work' ? `${groupedByQuote.length} project${groupedByQuote.length !== 1 ? 's' : ''}` : activeTab === 'scopes' ? `${scopeLogs.length} scope document${scopeLogs.length !== 1 ? 's' : ''}` : 'Capacity planning view'}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            variant={activeTab === 'work' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setActiveTab('work')}
          >
            <Wrench className="w-4 h-4 mr-1" /> My Work
          </Button>
          <Button
            variant={activeTab === 'scopes' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setActiveTab('scopes')}
            className="relative"
          >
            <FileText className="w-4 h-4 mr-1" /> Scopes
            {scopeLogs.length > 0 && (
              <span className="ml-1 bg-primary text-primary-foreground rounded-full text-[10px] px-1.5 py-0.5">{scopeLogs.length}</span>
            )}
          </Button>
          <Button
            variant={activeTab === 'availability' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setActiveTab('availability')}
          >
            <BarChart3 className="w-4 h-4 mr-1" /> Availability
          </Button>
        </div>
      </div>

      {activeTab === 'availability' ? (
        <ContractorAvailability />
      ) : activeTab === 'scopes' ? (
        <div className="space-y-3">
          {scopeLogs.length === 0 ? (
            <Card className="p-12 text-center">
              <FileText className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
              <p className="font-semibold text-foreground">No scopes received yet</p>
              <p className="text-sm text-muted-foreground mt-1">Scope documents sent to you will appear here.</p>
            </Card>
          ) : (
            scopeLogs.map(log => (
              <Card key={log.id} className="px-5 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="p-2 rounded-lg bg-primary/10 shrink-0 mt-0.5">
                      <FileText className="w-4 h-4 text-primary" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-foreground truncate">{log.subject}</p>
                      <div className="flex flex-wrap gap-3 mt-1 text-xs text-muted-foreground">
                        {log.customer_name && <span>Customer: <strong className="text-foreground">{log.customer_name}</strong></span>}
                        {log.quote_number && <span>Quote: <strong className="text-foreground">{log.quote_number}</strong></span>}
                        {log.details && <span>Trade: <strong className="text-foreground">{log.details}</strong></span>}
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        {log.created_date ? format(new Date(log.created_date), 'MMM d, yyyy h:mm a') : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-xs font-medium px-2 py-1 rounded-full ${log.status === 'success' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                      {log.status === 'success' ? 'Delivered' : 'Failed'}
                    </span>
                    {log.pdf_url && (
                      <a href={log.pdf_url} target="_blank" rel="noopener noreferrer">
                        <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs">
                          <Download className="w-3.5 h-3.5" /> View PDF
                        </Button>
                      </a>
                    )}
                  </div>
                </div>
                {/* PDF Preview */}
                {log.pdf_url && (
                  <div className="mt-3 rounded-lg overflow-hidden border border-border">
                    <iframe
                      src={log.pdf_url}
                      className="w-full"
                      style={{ height: '420px' }}
                      title={log.subject}
                    />
                  </div>
                )}
              </Card>
            ))
          )}
        </div>
      ) : groupedByQuote.length === 0 ? (
        <Card className="p-12 text-center">
          <Wrench className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="font-semibold text-foreground">No assignments yet</p>
          <p className="text-sm text-muted-foreground mt-1">You have no scope items assigned to you at this time.</p>
        </Card>
      ) : (
        groupedByQuote.map(({ quote, items }) => {
          const statusConfig = STATUS_CONFIG[quote.status] || STATUS_CONFIG['In-progress'];
          const StatusIcon = statusConfig.icon;
          return (
            <Card key={quote.id} className="overflow-hidden">
              {/* Project Header */}
              <div className="px-6 py-4 border-b bg-muted/30 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-sm font-semibold text-primary">{quote.quote_number}</span>
                    <span className="text-muted-foreground">·</span>
                    <span className="font-semibold text-foreground">{quote.renovation_type}</span>
                  </div>
                  <div className="flex items-center gap-4 mt-1 flex-wrap">
                    <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                      <User className="w-3.5 h-3.5" />
                      {quote.customer_name}
                    </div>
                    {quote.customer_address && (
                      <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                        <MapPin className="w-3.5 h-3.5" />
                        {quote.customer_address}
                      </div>
                    )}
                    {quote.quote_date && (
                      <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                        <Calendar className="w-3.5 h-3.5" />
                        {format(new Date(quote.quote_date), 'MMM d, yyyy')}
                      </div>
                    )}
                  </div>
                </div>
                <div className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold ${statusConfig.bg} ${statusConfig.color} shrink-0`}>
                  <StatusIcon className="w-3.5 h-3.5" />
                  {statusConfig.label}
                </div>
              </div>

              {/* Scope Items */}
              <div className="divide-y">
                {items.map((item, i) => {
                  const tradeColor = SCOPE_COLORS[item.assigned_contractor_trade] || SCOPE_COLORS['Labour'];
                  return (
                    <div key={item.id || i} className="px-6 py-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <span className="font-semibold text-sm text-foreground">{item.line_item_name}</span>
                            {item.assigned_contractor_trade && (
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${tradeColor.bg} ${tradeColor.text} ${tradeColor.border}`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${tradeColor.dot}`} />
                                {item.assigned_contractor_trade}
                              </span>
                            )}
                          </div>
                          {/* Trade-specific description */}
                          {(() => {
                            const trade = item.assigned_contractor_trade;
                            const tradeDesc =
                              trade === 'Labour' ? item.labour_description :
                              trade === 'Plumbing' ? item.plumbing_description :
                              trade === 'Electrical' ? item.electrical_description :
                              trade === 'HVAC' ? item.hvac_description :
                              item.description;
                            const desc = tradeDesc || item.scope_description || item.description;
                            return desc ? <p className="text-sm text-muted-foreground leading-relaxed">{desc}</p> : null;
                          })()}
                          {item.contractor_notes && (
                            <div className="mt-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-md text-sm text-amber-800">
                              <span className="font-semibold">Notes: </span>{item.contractor_notes}
                            </div>
                          )}
                          <InstallerAssignPicker
                            serviceLineItemId={item.id}
                            currentAssigneeName={item.assigned_contractor_name}
                            userFullName={user?.full_name}
                            userEmail={user?.email}
                            onAssigned={() => {
                              queryClient.invalidateQueries({ queryKey: ['contractorItems', user?.email] });
                            }}
                          />
                        </div>
                        <div className="text-right shrink-0">
                          {item.quantity > 1 && (
                            <span className="text-xs text-muted-foreground">Qty: {item.quantity}</span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Materials Section */}
              {(() => {
                const quoteMaterials = allMaterials.filter(m => m.quote_id === quote.id && m.material);
                if (quoteMaterials.length === 0) return null;
                return (
                  <div className="px-6 py-4 border-t bg-slate-50/60">
                    <div className="flex items-center gap-2 mb-3">
                      <Package className="w-4 h-4 text-slate-500" />
                      <span className="text-sm font-semibold text-slate-700">Materials</span>
                      <span className="text-xs text-muted-foreground">
                        ({quoteMaterials.filter(m => m.received_on_site).length}/{quoteMaterials.length} received)
                      </span>
                    </div>
                    <div className="space-y-2">
                      {quoteMaterials.map((mat) => (
                        <div key={mat.id} className={`flex items-center gap-3 px-3 py-2 rounded-lg border transition-colors ${mat.received_on_site ? 'bg-emerald-50 border-emerald-200' : 'bg-white border-border'}`}>
                          <Checkbox
                            checked={!!mat.received_on_site}
                            onCheckedChange={(checked) => handleMaterialReceived(mat.id, checked)}
                          />
                          <div className="flex-1 min-w-0">
                            <span className={`text-sm font-medium ${mat.received_on_site ? 'line-through text-muted-foreground' : 'text-foreground'}`}>
                              {mat.material}
                            </span>
                            {mat.description && <p className="text-xs text-muted-foreground truncate">{mat.description}</p>}
                          </div>
                          {mat.quantity > 1 && <span className="text-xs text-muted-foreground shrink-0">Qty: {mat.quantity}</span>}
                          {mat.received_on_site && (
                            <span className="text-xs font-medium text-emerald-600 shrink-0">Received ✓</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Photos Section */}
              {(() => {
                const quotePhotos = allAttachments.filter(a => a.quote_id === quote.id);
                const isUploading = uploadingQuoteId === quote.id;
                return (
                  <div className="px-6 py-4 border-t">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <Camera className="w-4 h-4 text-slate-500" />
                        <span className="text-sm font-semibold text-slate-700">Site Photos</span>
                        {quotePhotos.length > 0 && (
                          <span className="text-xs text-muted-foreground">({quotePhotos.length})</span>
                        )}
                      </div>
                      <label className="cursor-pointer">
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          className="hidden"
                          onChange={e => handlePhotoUpload(quote.id, e.target.files)}
                          disabled={isUploading}
                        />
                        <Button variant="outline" size="sm" className="gap-1.5 text-xs pointer-events-none" asChild>
                          <span>
                            {isUploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
                            {isUploading ? 'Uploading...' : 'Upload Photo'}
                          </span>
                        </Button>
                      </label>
                    </div>
                    {quotePhotos.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No photos uploaded yet.</p>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                        {quotePhotos.map(photo => (
                          <div key={photo.id} className="relative group rounded-lg overflow-hidden border border-border aspect-square bg-muted">
                            <img
                              src={photo.file_url}
                              alt={photo.file_name}
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                              <a href={photo.file_url} target="_blank" rel="noopener noreferrer">
                                <Button variant="secondary" size="icon" className="h-7 w-7">
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </Button>
                              </a>
                              <Button
                                variant="destructive"
                                size="icon"
                                className="h-7 w-7"
                                onClick={() => handleDeletePhoto(photo.id)}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Store/Rep Info Footer */}
              <div className="px-6 py-3 bg-muted/20 border-t flex flex-wrap gap-4 text-xs text-muted-foreground">
                {quote.store_name && <span>Store: <strong className="text-foreground">{quote.store_name}</strong></span>}
                {quote.sales_rep_name && <span>Sales Rep: <strong className="text-foreground">{quote.sales_rep_name}</strong></span>}
                {quote.sales_rep_phone && <span>📞 {quote.sales_rep_phone}</span>}
              </div>
            </Card>
          );
        })
      )}
    </div>
  );
}