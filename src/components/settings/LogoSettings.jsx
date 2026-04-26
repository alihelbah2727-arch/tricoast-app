import React, { useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Upload, Trash2, Loader2, ImageIcon } from 'lucide-react';
import { toast } from 'sonner';

export default function LogoSettings() {
  const fileInputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const queryClient = useQueryClient();

  const { data: settings = [] } = useQuery({
    queryKey: ['appSettings', 'company_logo'],
    queryFn: () => base44.entities.AppSettings.filter({ key: 'company_logo' }),
  });

  const logoUrl = settings[0]?.value || null;
  const settingId = settings[0]?.id || null;

  const saveMutation = useMutation({
    mutationFn: (url) => {
      if (settingId) {
        return base44.entities.AppSettings.update(settingId, { value: url });
      }
      return base44.entities.AppSettings.create({ key: 'company_logo', value: url });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['appSettings', 'company_logo'] });
      queryClient.invalidateQueries({ queryKey: ['appSettings'] });
      toast.success('Company logo saved');
    },
  });

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const { file_url } = await base44.integrations.Core.UploadFile({ file });
    await saveMutation.mutateAsync(file_url);
    setUploading(false);
    e.target.value = '';
  };

  const handleRemove = async () => {
    if (!settingId) return;
    await base44.entities.AppSettings.update(settingId, { value: '' });
    queryClient.invalidateQueries({ queryKey: ['appSettings', 'company_logo'] });
    queryClient.invalidateQueries({ queryKey: ['appSettings'] });
    toast.success('Logo removed');
  };

  return (
    <Card className="p-6 mt-6">
      <h2 className="text-sm font-semibold text-foreground mb-1">Company Logo</h2>
      <p className="text-xs text-muted-foreground mb-5">Displayed in the sidebar header and on generated quote documents.</p>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileChange}
      />

      {logoUrl ? (
        <div className="flex flex-col items-start gap-4">
          <div className="border border-border rounded-lg p-4 bg-muted/30 inline-block">
            <img src={logoUrl} alt="Company logo" className="max-h-20 max-w-xs object-contain" />
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()} disabled={uploading} className="gap-2">
              {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              Replace Logo
            </Button>
            <Button variant="ghost" size="sm" onClick={handleRemove} className="gap-2 text-destructive hover:text-destructive">
              <Trash2 className="w-4 h-4" /> Remove
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="outline" onClick={() => fileInputRef.current?.click()} disabled={uploading} className="gap-2">
          {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImageIcon className="w-4 h-4" />}
          {uploading ? 'Uploading...' : 'Upload Logo'}
        </Button>
      )}
    </Card>
  );
}