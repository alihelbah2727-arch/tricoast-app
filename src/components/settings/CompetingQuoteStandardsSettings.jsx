import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Save, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

const SETTING_KEY = 'tricoast_standards';

const DEFAULT_STANDARDS = {
  offering_description: 'Home Depot authorized contractor, licensed trades, HST included, 2-year workmanship warranty, permits pulled and managed, structured payment milestones.',
  comparison_categories: [
    { label: 'Total Cost', our_value: 'Transparent pricing with HST included' },
    { label: 'Payment Terms', our_value: 'Structured milestone payments' },
    { label: 'Permit Handling', our_value: 'All permits pulled and managed by Tri Coast' },
    { label: 'Timeline', our_value: 'Defined project schedule provided upfront' },
    { label: 'Warranty', our_value: '2-year workmanship warranty' },
    { label: 'Licensed Trades', our_value: 'Fully licensed plumbers, electricians, and HVAC techs' },
  ],
  key_advantages: [
    'Home Depot authorized — backed by Canada\'s largest home improvement retailer',
    'All permits handled — we pull and manage all required building permits',
    '2-year workmanship warranty on all completed work',
    'Licensed and insured trades for every discipline (plumbing, electrical, HVAC)',
    'Dedicated project manager and structured payment milestones',
  ],
};

export default function CompetingQuoteStandardsSettings() {
  const queryClient = useQueryClient();
  const [standards, setStandards] = useState(DEFAULT_STANDARDS);
  const [newCategory, setNewCategory] = useState({ label: '', our_value: '' });
  const [newAdvantage, setNewAdvantage] = useState('');

  const { data: settings = [], isLoading } = useQuery({
    queryKey: ['appSettings', SETTING_KEY],
    queryFn: () => base44.entities.AppSettings.filter({ key: SETTING_KEY }),
  });

  useEffect(() => {
    if (settings.length > 0) {
      try {
        setStandards(JSON.parse(settings[0].value));
      } catch {
        setStandards(DEFAULT_STANDARDS);
      }
    } else if (!isLoading) {
      setStandards(DEFAULT_STANDARDS);
    }
  }, [settings, isLoading]);

  const saveMutation = useMutation({
    mutationFn: async (data) => {
      const value = JSON.stringify(data);
      if (settings.length > 0) {
        return base44.entities.AppSettings.update(settings[0].id, { value });
      } else {
        return base44.entities.AppSettings.create({ key: SETTING_KEY, value });
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['appSettings', SETTING_KEY] });
      toast.success('Standards saved successfully');
    },
  });

  const updateCategory = (index, field, value) => {
    setStandards(prev => ({
      ...prev,
      comparison_categories: prev.comparison_categories.map((c, i) =>
        i === index ? { ...c, [field]: value } : c
      ),
    }));
  };

  const removeCategory = (index) => {
    setStandards(prev => ({
      ...prev,
      comparison_categories: prev.comparison_categories.filter((_, i) => i !== index),
    }));
  };

  const addCategory = () => {
    if (!newCategory.label.trim()) return;
    setStandards(prev => ({
      ...prev,
      comparison_categories: [...prev.comparison_categories, { ...newCategory }],
    }));
    setNewCategory({ label: '', our_value: '' });
  };

  const removeAdvantage = (index) => {
    setStandards(prev => ({
      ...prev,
      key_advantages: prev.key_advantages.filter((_, i) => i !== index),
    }));
  };

  const addAdvantage = () => {
    if (!newAdvantage.trim()) return;
    setStandards(prev => ({
      ...prev,
      key_advantages: [...prev.key_advantages, newAdvantage.trim()],
    }));
    setNewAdvantage('');
  };

  if (isLoading) return <div className="flex justify-center py-8"><div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>;

  return (
    <div className="space-y-6">
      {/* General Offering Description */}
      <Card className="p-6">
        <h3 className="text-sm font-semibold mb-1">General Offering Description</h3>
        <p className="text-xs text-muted-foreground mb-3">This text is provided to the AI as context about Tri Coast's typical offering when analyzing competing quotes.</p>
        <Textarea
          rows={3}
          value={standards.offering_description}
          onChange={e => setStandards(prev => ({ ...prev, offering_description: e.target.value }))}
          placeholder="Describe Tri Coast's typical offering..."
        />
      </Card>

      {/* Comparison Categories */}
      <Card className="p-6">
        <h3 className="text-sm font-semibold mb-1">Comparison Categories</h3>
        <p className="text-xs text-muted-foreground mb-4">These are the categories the AI compares against (e.g. Cost, Warranty). Define what Tri Coast offers for each.</p>
        <div className="space-y-3 mb-4">
          {standards.comparison_categories.map((cat, i) => (
            <div key={i} className="flex gap-2 items-start">
              <Input
                className="w-40 shrink-0"
                placeholder="Category"
                value={cat.label}
                onChange={e => updateCategory(i, 'label', e.target.value)}
              />
              <Input
                className="flex-1"
                placeholder="Our value / offering"
                value={cat.our_value}
                onChange={e => updateCategory(i, 'our_value', e.target.value)}
              />
              <Button variant="ghost" size="icon" className="text-destructive hover:bg-destructive/10 shrink-0" onClick={() => removeCategory(i)}>
                <Trash2 className="w-4 h-4" />
              </Button>
            </div>
          ))}
        </div>
        <div className="flex gap-2 items-start border-t pt-4">
          <Input
            className="w-40 shrink-0"
            placeholder="New category..."
            value={newCategory.label}
            onChange={e => setNewCategory(p => ({ ...p, label: e.target.value }))}
          />
          <Input
            className="flex-1"
            placeholder="Our value..."
            value={newCategory.our_value}
            onChange={e => setNewCategory(p => ({ ...p, our_value: e.target.value }))}
            onKeyDown={e => e.key === 'Enter' && addCategory()}
          />
          <Button variant="outline" size="icon" onClick={addCategory} disabled={!newCategory.label.trim()} className="shrink-0">
            <Plus className="w-4 h-4" />
          </Button>
        </div>
      </Card>

      {/* Key Advantages */}
      <Card className="p-6">
        <h3 className="text-sm font-semibold mb-1">Key Advantages</h3>
        <p className="text-xs text-muted-foreground mb-4">Bullet points shown in the "Why Choose Tri Coast" section after an analysis.</p>
        <div className="space-y-2 mb-4">
          {standards.key_advantages.map((adv, i) => (
            <div key={i} className="flex gap-2 items-center">
              <Input
                className="flex-1"
                value={adv}
                onChange={e => {
                  const updated = [...standards.key_advantages];
                  updated[i] = e.target.value;
                  setStandards(prev => ({ ...prev, key_advantages: updated }));
                }}
              />
              <Button variant="ghost" size="icon" className="text-destructive hover:bg-destructive/10 shrink-0" onClick={() => removeAdvantage(i)}>
                <Trash2 className="w-4 h-4" />
              </Button>
            </div>
          ))}
        </div>
        <div className="flex gap-2 border-t pt-4">
          <Input
            className="flex-1"
            placeholder="New advantage..."
            value={newAdvantage}
            onChange={e => setNewAdvantage(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && addAdvantage()}
          />
          <Button variant="outline" size="icon" onClick={addAdvantage} disabled={!newAdvantage.trim()}>
            <Plus className="w-4 h-4" />
          </Button>
        </div>
      </Card>

      <Button onClick={() => saveMutation.mutate(standards)} disabled={saveMutation.isPending} className="gap-2 w-full">
        <Save className="w-4 h-4" />
        {saveMutation.isPending ? 'Saving...' : 'Save Standards'}
      </Button>
    </div>
  );
}