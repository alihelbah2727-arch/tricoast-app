import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2, Save, X, FileText, Globe, User } from 'lucide-react';
import { collectAllPages } from '@/lib/kpiPaging';
import { toast } from 'sonner';

export default function TemplateLibrary({ onLoadTemplate, onClose }) {
  const [templates, setTemplates] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [name, setName] = React.useState('');
  const [subject, setSubject] = React.useState('');
  const [message, setMessage] = React.useState('');
  const [isGlobal, setIsGlobal] = React.useState(false);

  React.useEffect(() => {
    loadTemplates();
  }, []);

  const loadTemplates = async () => {
    try {
      // The panel lists every saved template, so the read is walked page by page.
      const { items: allTemplates } = await collectAllPages((cursor, pageSize) => base44.entities.UpdateTemplate.list({
        limit: pageSize,
        ...(cursor ? { cursor } : {}),
      }));
      setTemplates(allTemplates);
    } catch (error) {
      toast.error('Failed to load templates');
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!name.trim() || !subject.trim() || !message.trim()) {
      toast.error('All fields are required');
      return;
    }

    setSaving(true);
    try {
      await base44.entities.UpdateTemplate.create({
        name: name.trim(),
        subject: subject.trim(),
        message: message.trim(),
        is_global: isGlobal,
      });
      toast.success('Template saved');
      setName('');
      setSubject('');
      setMessage('');
      setIsGlobal(false);
      loadTemplates();
    } catch (error) {
      toast.error('Failed to save template');
      console.error(error);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (templateId) => {
    try {
      await base44.entities.UpdateTemplate.delete(templateId);
      toast.success('Template deleted');
      loadTemplates();
    } catch (error) {
      toast.error('Failed to delete template');
      console.error(error);
    }
  };

  const handleLoad = (template) => {
    onLoadTemplate(template);
    onClose();
  };

  return (
    <div className="space-y-4">
      {/* Save New Template */}
      <Card className="p-4 bg-slate-50">
        <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
          <Save className="w-4 h-4" />
          Save Current as Template
        </h3>
        <div className="space-y-3">
          <Input
            placeholder="Template name (e.g., 'Monthly Bug Fixes')"
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={saving}
          />
          <Input
            placeholder="Subject line"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            disabled={saving}
          />
          <Input
            placeholder="Message content (plain text preview)"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            disabled={saving}
          />
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={isGlobal}
              onChange={(e) => setIsGlobal(e.target.checked)}
              className="rounded"
            />
            <span className="flex items-center gap-1">
              <Globe className="w-3 h-3" />
              Make available to all users (not just me)
            </span>
          </label>
          <Button onClick={handleSave} disabled={saving || !name.trim() || !subject.trim() || !message.trim()} className="w-full gap-2">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save Template
          </Button>
        </div>
      </Card>

      {/* Template List */}
      <div>
        <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
          <FileText className="w-4 h-4" />
          Saved Templates ({templates.length})
        </h3>
        {loading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
          </div>
        ) : templates.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-8">No templates saved yet.</p>
        ) : (
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {templates.map((template) => (
              <Card key={template.id} className="p-3 hover:bg-slate-50 transition-colors">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-medium text-sm truncate">{template.name}</span>
                      {template.is_global && (
                        <span className="text-xs px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 flex items-center gap-1">
                          <Globe className="w-2.5 h-2.5" />
                          Global
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground truncate">{template.subject}</p>
                    <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                      {template.message.replace(/<[^>]*>/g, '').slice(0, 100)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button variant="outline" size="sm" onClick={() => handleLoad(template)}>
                      Load
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDelete(template.id)}
                      className="h-8 w-8 text-destructive hover:text-destructive"
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}