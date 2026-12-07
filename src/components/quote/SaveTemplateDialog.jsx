import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import ReactQuill from 'react-quill-new';
import 'react-quill-new/dist/quill.snow.css';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

export default function SaveTemplateDialog({ isOpen, onClose, quote, serviceLines, materialLines }) {
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isGlobal, setIsGlobal] = useState(false);
  const [loading, setLoading] = useState(false);
  const queryClient = useQueryClient();

  const handleSave = async () => {
    if (!name.trim()) {
      toast.error('Template name is required');
      return;
    }

    setLoading(true);
    try {
      await base44.entities.QuoteTemplate.create({
        name: name.trim(),
        renovation_type: quote.renovation_type,
        description: description.trim(),
        // The scope pricing and catalog identity travel with the template, so a
        // loaded line reaches the same trade scope documents as the quote it was
        // saved from (a template used to store only the unit price).
        service_lines: serviceLines.map(line => ({
          category: line.category,
          service_type: line.service_type || line.category,
          line_item_name: line.line_item_name,
          description: line.description,
          unit_price: line.unit_price,
          quantity: line.quantity,
          is_optional: line.is_optional,
          service_number: line.service_number || '',
          scope_labour_prices: line.scope_labour_prices || {},
          assigned_scopes: line.assigned_scopes || [],
        })),
        material_lines: materialLines.map(line => ({
          material: line.material,
          sku: line.sku,
          unit_price: line.unit_price,
          quantity: line.quantity,
          source: line.source,
          description: line.description
        })),
        management_fee_enabled: quote.management_fee_enabled,
        materials_markup_pct: quote.materials_markup_pct,
        created_by_email: user.email,
        is_global: isGlobal
      });

      toast.success(`Template "${name}" saved successfully`);
      queryClient.invalidateQueries({ queryKey: ['quote-templates'] });
      onClose();
    } catch (error) {
      toast.error('Failed to save template');
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Save as Template</DialogTitle>
          <DialogDescription>Save this quote configuration for future use</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <Label>Template Name *</Label>
            <Input
              placeholder="e.g., Standard 4-Piece Bathroom"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1"
            />
          </div>

          <div>
            <Label>Renovation Type</Label>
            <Input disabled value={quote.renovation_type} className="mt-1 bg-muted" />
          </div>

          <div>
            <Label>Description</Label>
            <ReactQuill
              theme="snow"
              placeholder="What's included in this template..."
              value={description}
              onChange={setDescription}
              className="mt-1 bg-background"
              modules={{
                toolbar: [
                  ['bold', 'italic', 'underline'],
                  [{ list: 'ordered' }, { list: 'bullet' }],
                  [{ indent: '-1' }, { indent: '+1' }],
                  ['clean']
                ]
              }}
              formats={[
                'bold', 'italic', 'underline',
                'list', 'bullet',
                'indent'
              ]}
            />
          </div>

          <div className="flex items-center gap-2">
            <Checkbox
              id="global"
              checked={isGlobal}
              onCheckedChange={setIsGlobal}
            />
            <label htmlFor="global" className="text-sm cursor-pointer">
              Make available to all sales reps
            </label>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSave} disabled={loading}>
            {loading ? 'Saving...' : 'Save Template'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}