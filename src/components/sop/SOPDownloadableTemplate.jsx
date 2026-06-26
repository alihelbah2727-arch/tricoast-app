import React from 'react';
import { Download, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export default function SOPDownloadableTemplate({ title, description, templates }) {
  const handleDownload = (template) => {
    const blob = new Blob([template.content], { type: template.mimeType || 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = template.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Card className="mb-6 border-purple-200 bg-purple-50">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg font-semibold text-slate-800 flex items-center gap-2">
          <FileText className="w-5 h-5 text-purple-600" />
          {title}
        </CardTitle>
        {description && (
          <p className="text-sm text-slate-600 mt-1">{description}</p>
        )}
      </CardHeader>
      <CardContent>
        <div className="space-y-2">
          {templates.map((template, index) => (
            <div
              key={index}
              className="flex items-center justify-between p-3 bg-white rounded-lg border border-purple-100"
            >
              <div className="flex-1">
                <p className="text-sm font-medium text-slate-700">{template.name}</p>
                {template.description && (
                  <p className="text-xs text-slate-500 mt-0.5">{template.description}</p>
                )}
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleDownload(template)}
                className="gap-2 shrink-0"
              >
                <Download className="w-4 h-4" />
                Download
              </Button>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}