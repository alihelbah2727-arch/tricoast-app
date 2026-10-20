import { useState, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useQuery } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Search, Loader2 } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';
import ReactMarkdown from 'react-markdown';

export default function LoadTemplateDialog({ isOpen, onClose, renovationType, onLoad }) {
  const { user } = useAuth();
  const [search, setSearch] = useState('');

  const [filterByReno, setFilterByReno] = useState(true);

  const { data: allTemplates = [], isLoading } = useQuery({
    queryKey: ['quote-templates-all'],
    queryFn: async () => {
      const templates = await base44.entities.QuoteTemplate.list();
      return templates.filter(t => t.is_global || t.created_by_email === user.email);
    },
    enabled: isOpen,
    staleTime: 0,
  });

  const templates = (filterByReno && renovationType)
    ? allTemplates.filter(t => !t.renovation_type || t.renovation_type === renovationType)
    : allTemplates;

  const filtered = useMemo(() => {
    if (!search.trim()) return templates;
    const lower = search.toLowerCase();
    return templates.filter(t => 
      t.name.toLowerCase().includes(lower) ||
      t.description?.toLowerCase().includes(lower)
    );
  }, [templates, search]);

  const handleLoad = (template) => {
    try {
      onLoad(template);
      toast.success(`Loaded template: ${template.name}`);
      onClose();
    } catch (error) {
      toast.error('Failed to load template');
      console.error(error);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Load Template</DialogTitle>
          <DialogDescription>
            {renovationType
              ? `${allTemplates.length} template(s) available`
              : 'No renovation type selected — showing all templates.'}
          </DialogDescription>
        </DialogHeader>

        {renovationType && (
          <div className="flex items-center gap-2 text-sm">
            <Switch checked={filterByReno} onCheckedChange={setFilterByReno} id="reno-filter" />
            <label htmlFor="reno-filter" className="cursor-pointer text-muted-foreground">
              Only show <span className="font-medium text-foreground">{renovationType}</span> templates
              <span className="ml-1 text-xs">({templates.length} of {allTemplates.length})</span>
            </label>
          </div>
        )}
        <div className="relative">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search templates..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>

        <div className="flex-1 overflow-y-auto space-y-2">
          {isLoading ? (
            <div className="flex items-center justify-center h-32">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              {templates.length === 0 
                ? (renovationType ? 'No templates available for this renovation type' : 'No templates available. Create one from the Quote Builder first.')
                : 'No matching templates found'}
            </div>
          ) : (
            filtered.map(template => (
              <Card key={template.id} className="p-4 cursor-pointer hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <h3 className="font-medium">{template.name}</h3>
                    {template.description && (
                      <div className="text-sm text-muted-foreground mt-1 prose prose-sm max-w-none">
                        <ReactMarkdown>{template.description}</ReactMarkdown>
                      </div>
                    )}
                    <div className="flex gap-2 mt-3 flex-wrap">
                      <Badge variant="outline" className="text-xs">
                        {template.service_lines?.length || 0} service items
                      </Badge>
                      <Badge variant="outline" className="text-xs">
                        {template.material_lines?.length || 0} materials
                      </Badge>
                      {template.is_global && (
                        <Badge variant="secondary" className="text-xs">Global</Badge>
                      )}
                    </div>
                  </div>
                  <Button 
                    size="sm"
                    onClick={() => handleLoad(template)}
                    className="ml-4 flex-shrink-0"
                  >
                    Load
                  </Button>
                </div>
              </Card>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}