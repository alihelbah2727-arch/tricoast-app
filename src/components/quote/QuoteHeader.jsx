import React from 'react';
import { Save, Eye, ArrowLeft, Loader2, Calculator, GitBranch, FileText, MessageSquare, Package, FileDown, CheckCircle2, BellRing, ClipboardList, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import StatusPill from '@/components/StatusPill';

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
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => onNavigate('/')}>
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <div>
          <h1 className="text-xl font-bold">{isNew ? 'New Quote' : `${quote.customer_name ? quote.customer_name + ' — ' : ''}Quote ${quote.quote_number}`}</h1>
          <div className="flex items-center gap-2 mt-1">
            <StatusPill status={quote.status} />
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
    </div>
  );
}