import { useState, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Search, FileText, ChevronDown, ChevronRight, Upload, Trash2, Globe } from 'lucide-react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';

export default function TemplatesPanel({ renovationType, onLoad }) {
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(true);
  const [deletingId, setDeletingId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const queryClient = useQueryClient();

  const { data: templates = [], isLoading } = useQuery({
    queryKey: ['quote-templates', renovationType, user.email],
    // The renovation type and the global/own rule are applied by the read, so
    // only the templates this panel can show are fetched.
    queryFn: () => base44.entities.QuoteTemplate.filter({
      renovation_type: renovationType,
      $or: [{ is_global: true }, { created_by_email: user.email }],
    }),
    enabled: !!renovationType,
  });

  const filtered = useMemo(() => {
    if (!search.trim()) return templates;
    const lower = search.toLowerCase();
    return templates.filter(t =>
      t.name.toLowerCase().includes(lower) ||
      t.description?.toLowerCase().includes(lower)
    );
  }, [templates, search]);

  const handleDelete = async (id) => {
    setDeletingId(id);
    try {
      await base44.entities.QuoteTemplate.delete(id);
      queryClient.invalidateQueries({ queryKey: ['quote-templates'] });
      toast.success('Template deleted');
    } catch {
      toast.error('Failed to delete template');
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  };

  if (!renovationType) {
    return (
      <div className="text-sm text-muted-foreground py-2 italic">
        Select a renovation type above to see available templates.
      </div>
    );
  }

  return (
    <div>
      <div
        className="flex items-center gap-2 cursor-pointer mb-3"
        onClick={() => setOpen(v => !v)}
      >
        {open ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
        <FileText className="w-4 h-4 text-primary" />
        <span className="text-sm font-semibold">Saved Templates</span>
        <Badge variant="outline" className="text-xs ml-1">{templates.length}</Badge>
      </div>

      {open && (
        <div className="space-y-2">
          {templates.length > 3 && (
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="Search templates..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 h-8 text-sm"
              />
            </div>
          )}

          {isLoading ? (
            <div className="text-sm text-muted-foreground py-2">Loading templates...</div>
          ) : filtered.length === 0 ? (
            <div className="text-sm text-muted-foreground py-2 italic">
              {templates.length === 0
                ? `No templates saved for ${renovationType} yet.`
                : 'No matching templates found.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {filtered.map(template => (
                <div
                  key={template.id}
                  className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3 hover:shadow-sm transition-shadow"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-sm truncate">{template.name}</div>
                      <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                        <Badge variant="outline" className="text-xs py-0">{template.service_lines?.length || 0} services</Badge>
                        <Badge variant="outline" className="text-xs py-0">{template.material_lines?.length || 0} materials</Badge>
                        {template.is_global && (
                          <Badge variant="secondary" className="text-xs py-0 gap-1">
                            <Globe className="w-2.5 h-2.5" /> Global
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 mt-auto pt-1">
                    <Button
                      size="sm"
                      className="flex-1 h-7 text-xs gap-1.5"
                      onClick={() => {
                        onLoad(template);
                        toast.success(`Loaded: ${template.name}`);
                      }}
                    >
                      <Upload className="w-3 h-3" /> Load
                    </Button>
                    {!template.is_global && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 w-7 p-0 text-destructive hover:text-destructive hover:bg-destructive/10"
                        disabled={deletingId === template.id}
                        onClick={() => setConfirmDeleteId(template.id)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <AlertDialog open={!!confirmDeleteId} onOpenChange={() => setConfirmDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Template</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this template? This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => handleDelete(confirmDeleteId)}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}