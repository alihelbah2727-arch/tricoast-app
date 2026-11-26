import React, { useState, useRef } from 'react';
import { Save, Eye, ArrowLeft, Loader2, Calculator, GitBranch, FileText, MessageSquare, Package, FileDown, CheckCircle2, BellRing, ClipboardList, EyeOff, Pencil, Check, X, UserCircle, History, Link2, FileSignature, Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useToast } from '@/components/ui/use-toast';
import StatusPill from '@/components/StatusPill';
import JobActivityDrawer from '@/components/quote/JobActivityDrawer';
import { getCustomerLink } from '@/lib/signLink';

export default function QuoteHeader({
  quote,
  isNew,
  isSalesRep,
  isAdmin,
  isSold,
  isPOOrderer,
  saving,
  savingVersion,
  hasUnsavedChanges,
  autoSaveStatus,
  hideprices,
  setHideprices,
  onNavigate,
  onSave,
  onOpenCalc,
  onOpenComments,
  onExportCSV,
  onOpenServiceCatalog,
  onOpenSaveTemplate,
  onOpenSaveVersion,
  onPreview,
  onAlertMaterialsComplete,
  alertingMaterials,
  canAlertMaterials,
  hasPendingCustomItems,
  onSaveLabel,
}) {
  const [editingLabel, setEditingLabel] = useState(false);
  const [labelValue, setLabelValue] = useState('');
  const [activityOpen, setActivityOpen] = useState(false);
  const inputRef = useRef(null);
  const { toast } = useToast();

  // Both customer links are issued by the server and carry their own token — a
  // quote id on its own no longer opens anything.
  const resolveCustomerLink = async (kind) => {
    const url = await getCustomerLink(kind, quote.id).catch(() => '');
    if (!url) {
      toast({
        title: kind === 'contract' ? 'Signing link unavailable' : 'No customer link yet',
        description: kind === 'contract'
          ? 'Could not create the signing link. Please try again.'
          : 'Send the quote first — its customer link is created when it is sent.',
        variant: 'destructive',
      });
      return '';
    }
    return url;
  };

  const copyLink = async (kind) => {
    const url = await resolveCustomerLink(kind);
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: `${kind === 'contract' ? 'Contract' : 'Quote'} link copied`, description: url });
    } catch {
      toast({ title: 'Copy failed', description: url, variant: 'destructive' });
    }
  };

  const emailLink = async (kind) => {
    const url = await resolveCustomerLink(kind);
    if (!url) return;
    const subject = kind === 'contract'
      ? `Your Contract — Quote ${quote.quote_number}`
      : `Your Quote ${quote.quote_number}`;
    const body = `Hi ${quote.customer_name || ''},\n\nPlease review your ${kind === 'contract' ? 'contract' : 'quote'} here:\n${url}\n\nBest,\n${quote.sales_rep_name || ''}`;
    window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  const startEdit = () => {
    setLabelValue(quote.quote_label || '');
    setEditingLabel(true);
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  const commitLabel = async () => {
    setEditingLabel(false);
    if (onSaveLabel) await onSaveLabel(labelValue.trim());
  };

  const cancelLabel = () => {
    setEditingLabel(false);
    setLabelValue('');
  };

  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => onNavigate('/')}>
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold">{isNew ? 'New Quote' : `${quote.customer_name ? quote.customer_name + ' — ' : ''}Quote ${quote.quote_number}`}</h1>
            {!isNew && (
              editingLabel ? (
                <div className="flex items-center gap-1">
                  <Input
                    ref={inputRef}
                    value={labelValue}
                    onChange={e => setLabelValue(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') commitLabel(); if (e.key === 'Escape') cancelLabel(); }}
                    placeholder="Add a label..."
                    className="h-7 text-sm w-44 px-2"
                  />
                  <Button variant="ghost" size="icon" className="h-6 w-6" onClick={commitLabel}><Check className="w-3.5 h-3.5 text-emerald-600" /></Button>
                  <Button variant="ghost" size="icon" className="h-6 w-6" onClick={cancelLabel}><X className="w-3.5 h-3.5 text-muted-foreground" /></Button>
                </div>
              ) : (
                <button onClick={startEdit} className="flex items-center gap-1 group/label">
                  {quote.quote_label ? (
                    <span className="text-sm font-medium text-primary bg-primary/10 px-2 py-0.5 rounded-full">{quote.quote_label}</span>
                  ) : (
                    <span className="text-xs text-muted-foreground/50 italic opacity-0 group-hover/label:opacity-100 transition-opacity">+ Add label</span>
                  )}
                  <Pencil className="w-3 h-3 text-muted-foreground opacity-0 group-hover/label:opacity-100 transition-opacity" />
                </button>
              )
            )}
          </div>
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            <StatusPill status={quote.status} />
            {quote.lead_id && !String(quote.lead_id).startsWith('PL-') && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onNavigate(`/leads?leadId=${quote.lead_id}`)}
                className="gap-1 h-6 px-2 text-xs"
                title="Open parent lead card"
              >
                <UserCircle className="w-3.5 h-3.5" /> View Lead
              </Button>
            )}
            {!isNew && (
              <div className={`text-xs font-medium px-2 py-1 rounded transition-all ${
                autoSaveStatus === 'saving' ? 'text-amber-600 bg-amber-50' :
                autoSaveStatus === 'saved' ? 'text-emerald-600 bg-emerald-50' :
                autoSaveStatus === 'error' ? 'text-red-600 bg-red-50' :
                'text-slate-400'
              }`}>
                {autoSaveStatus === 'saving' && '⏳ Saving...'}
                {autoSaveStatus === 'saved' && '✓ Saved'}
                {autoSaveStatus === 'error' && '⚠ Auto-save failed'}
                {autoSaveStatus === 'idle' && hasUnsavedChanges && '● Unsaved changes'}
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="flex gap-2 flex-wrap items-center">
        {isNew && (
          <Button variant="outline" onClick={() => onOpenSaveTemplate('load')} className="gap-2">
            <FileText className="w-4 h-4" /> Load Template
          </Button>
        )}
        {(isSalesRep || isAdmin) && !isSold && (
          <Button variant="outline" size="icon" onClick={onOpenCalc} title="Calculator">
            <Calculator className="w-4 h-4" />
          </Button>
        )}
        <div className="flex items-center gap-2 border rounded-lg px-3 py-1.5 bg-muted/50">
          <EyeOff className="w-4 h-4 text-muted-foreground" />
          <span className="text-sm text-muted-foreground">Client View</span>
          <Switch checked={hideprices} onCheckedChange={setHideprices} />
        </div>
        {!isNew && (isAdmin || isSalesRep) && !isSold && (
          <>
            <Button variant="outline" onClick={onOpenServiceCatalog} className="gap-2">
              <ClipboardList className="w-4 h-4" /> Add from Catalog
            </Button>
            <Button variant="outline" onClick={() => onOpenSaveTemplate('save')} className="gap-2">
              <FileText className="w-4 h-4" /> Save as Template
            </Button>
            <Button variant="outline" onClick={onOpenSaveVersion} disabled={savingVersion} className="gap-2">
              <GitBranch className="w-4 h-4" /> Save Version
            </Button>
          </>
        )}
        {!isNew && (
          <>
            <Button variant="outline" onClick={() => onOpenComments(quote.id, `Quote ${quote.quote_number}`)} className="gap-2">
              <MessageSquare className="w-4 h-4" /> Comments
            </Button>
            <Button variant="outline" onClick={() => setActivityOpen(true)} className="gap-2" title="Full job activity timeline">
              <History className="w-4 h-4" /> Activity
            </Button>
            <Button variant="outline" onClick={onExportCSV} className="gap-2">
              <FileDown className="w-4 h-4" /> Export CSV
            </Button>
            <Button variant="outline" onClick={() => onNavigate(`/material-order/${quote.id}`)} className="gap-2">
              <Package className="w-4 h-4" /> Purchase Order
            </Button>
            {isSold && (
              quote.materials_completion_notified ? (
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm font-medium">
                  <CheckCircle2 className="w-4 h-4" /> PO Notified
                </div>
              ) : (
                <Button
                  variant="outline"
                  onClick={onAlertMaterialsComplete}
                  disabled={alertingMaterials || !canAlertMaterials}
                  className="gap-2 border-amber-300 text-amber-700 hover:bg-amber-50"
                  title={!canAlertMaterials ? 'Requires all materials to have name, SKU, price/allowance + at least one drawing/photo' : 'Alert PO orderers that materials are complete'}
                >
                  {alertingMaterials ? <Loader2 className="w-4 h-4 animate-spin" /> : <BellRing className="w-4 h-4" />}
                  {alertingMaterials ? 'Notifying...' : 'Alert Materials Complete'}
                </Button>
              )
            )}
            <Button variant="outline" onClick={onPreview} className="gap-2">
              <Eye className="w-4 h-4" /> Preview
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" className="gap-2" title="Copy shareable link">
                  <Link2 className="w-4 h-4" /> Copy Link
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => copyLink('quote')} className="gap-2">
                  <Eye className="w-4 h-4" /> Copy Quote Link
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => copyLink('contract')} className="gap-2">
                  <FileSignature className="w-4 h-4" /> Copy Contract Link
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => emailLink('quote')} className="gap-2">
                  <Mail className="w-4 h-4" /> Email Quote Link (Outlook)
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => emailLink('contract')} className="gap-2">
                  <Mail className="w-4 h-4" /> Email Contract Link (Outlook)
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
        {!isPOOrderer && (
          <Button data-tour="save-quote-btn" onClick={onSave} disabled={saving} className="gap-2">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {saving ? 'Saving...' : 'Save Quote'}
          </Button>
        )}
        {isSold && (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-amber-50 border border-amber-200 text-amber-700 text-sm font-medium">
            <Eye className="w-4 h-4" /> Sold — Materials Editable
          </div>
        )}
      </div>
      {!isNew && (
        <JobActivityDrawer quoteId={quote.id} quote={quote} open={activityOpen} onOpenChange={setActivityOpen} />
      )}
    </div>
  );
}