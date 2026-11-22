import React, { useState } from 'react';
import { Check, Download, Clock, Mail, User, Calendar, AlertCircle, Info, Play, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export const SOPQuickReference = ({ items }) => {
  const iconMap = {
    clock: Clock,
    email: Mail,
    user: User,
    calendar: Calendar,
  };

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
      {items.map((item, i) => {
        const Icon = iconMap[item.icon] || Info;
        return (
          <div key={i} className="bg-slate-50 border border-slate-200 rounded-lg p-3">
            <div className="flex items-center gap-2 mb-1">
              <Icon className="w-4 h-4 text-orange-500" />
              <span className="text-xs text-slate-500">{item.label}</span>
            </div>
            <div className="text-sm font-semibold text-slate-800">{item.value}</div>
          </div>
        );
      })}
    </div>
  );
};

export const SOPAlert = ({ type = 'info', title, children }) => {
  const variants = {
    info: 'bg-blue-50 border-blue-200 text-blue-800',
    warning: 'bg-amber-50 border-amber-200 text-amber-800',
    error: 'bg-red-50 border-red-200 text-red-800',
    success: 'bg-green-50 border-green-200 text-green-800',
  };

  return (
    <Alert className={variants[type]}>
      <AlertCircle className="h-4 w-4" />
      <AlertDescription>
        {title && <strong className="block mb-1">{title}</strong>}
        {children}
      </AlertDescription>
    </Alert>
  );
};

export const SOPWorkflowDiagram = ({ title, steps }) => (
  <div className="mb-6">
    <h3 className="text-lg font-semibold text-slate-800 mb-4">{title}</h3>
    <div className="space-y-4">
      {steps.map((step, index) => (
        <div key={index} className="flex gap-4">
          <div className="flex flex-col items-center">
            <div className="w-8 h-8 rounded-full bg-orange-500 text-white flex items-center justify-center font-bold text-sm shrink-0">
              {index + 1}
            </div>
            {index < steps.length - 1 && <div className="w-0.5 h-8 bg-slate-300 my-2" />}
          </div>
          <div className="flex-1 bg-slate-50 border border-slate-200 rounded-lg p-4">
            <div className="flex items-start justify-between gap-2 mb-2">
              <h4 className="font-semibold text-slate-800">{step.title}</h4>
              {step.trigger && (
                <span className="text-xs font-medium text-orange-600 bg-orange-50 px-2 py-1 rounded whitespace-nowrap">
                  <ArrowRight className="w-3 h-3 inline mr-1" />{step.trigger}
                </span>
              )}
            </div>
            {step.description && <p className="text-sm text-slate-600 mb-2">{step.description}</p>}
            {step.outcome && (
              <div className="text-xs text-slate-500 pt-2 border-t border-slate-200">
                <strong>Outcome:</strong> {step.outcome}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  </div>
);

export const SOPChecklist = ({ title, items, downloadable, templateName }) => {
  const [checkedItems, setCheckedItems] = React.useState({});

  const toggleItem = (index) => {
    setCheckedItems(prev => ({ ...prev, [index]: !prev[index] }));
  };

  const completedCount = Object.values(checkedItems).filter(Boolean).length;
  const progress = items.length > 0 ? (completedCount / items.length) * 100 : 0;

  const handleDownloadTemplate = () => {
    const template = `SOP Checklist: ${title}\n${items.map((item, i) => `[ ] ${item}`).join('\n')}`;
    const blob = new Blob([template], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${templateName || 'checklist'}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Card className="mb-6">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-lg font-semibold text-slate-800">{title}</CardTitle>
          {downloadable && (
            <Button variant="outline" size="sm" onClick={handleDownloadTemplate} className="gap-2">
              <Download className="w-4 h-4" /> Template
            </Button>
          )}
        </div>
        <div className="mt-3">
          <div className="flex items-center justify-between text-xs text-slate-600 mb-1">
            <span>Progress: {completedCount}/{items.length}</span>
            <span>{Math.round(progress)}%</span>
          </div>
          <div className="w-full bg-slate-200 rounded-full h-2">
            <div className="bg-orange-500 h-2 rounded-full transition-all duration-300" style={{ width: `${progress}%` }} />
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="space-y-2">
          {items.map((item, index) => (
            <label key={index} className="flex items-start gap-3 p-3 rounded-lg hover:bg-slate-50 cursor-pointer transition-colors">
              <div className="mt-0.5">
                {checkedItems[index] ? (
                  <Check className="w-5 h-5 text-green-600" />
                ) : (
                  <div className="w-5 h-5 border-2 border-slate-400 rounded" />
                )}
              </div>
              <span className={`text-sm ${checkedItems[index] ? 'text-slate-500 line-through' : 'text-slate-700'}`}>
                {item}
              </span>
            </label>
          ))}
        </div>
      </CardContent>
    </Card>
  );
};

export const SOPDownloadableTemplate = ({ title, description, templates }) => {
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
        <CardTitle className="text-lg font-semibold text-slate-800">{title}</CardTitle>
        {description && <p className="text-sm text-slate-600 mt-1">{description}</p>}
      </CardHeader>
      <CardContent>
        <div className="space-y-2">
          {templates.map((template, index) => (
            <div key={index} className="flex items-center justify-between p-3 bg-white rounded-lg border border-purple-100">
              <div className="flex-1">
                <p className="text-sm font-medium text-slate-700">{template.name}</p>
                {template.description && <p className="text-xs text-slate-500 mt-0.5">{template.description}</p>}
              </div>
              <Button variant="outline" size="sm" onClick={() => handleDownload(template)} className="gap-2 shrink-0">
                <Download className="w-4 h-4" /> Download
              </Button>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
};

export const SOPVideoTutorial = ({ title, description, videoUrl, duration }) => (
  <Card className="mb-6 border-blue-200 bg-blue-50">
    <CardContent className="pt-6">
      <div className="flex items-start gap-4">
        <div className="w-16 h-16 rounded-lg bg-blue-500 text-white flex items-center justify-center shrink-0">
          <Play className="w-8 h-8" />
        </div>
        <div className="flex-1">
          <h4 className="text-base font-semibold text-slate-800 mb-1">{title}</h4>
          {description && <p className="text-sm text-slate-600 mb-3">{description}</p>}
          <div className="flex items-center gap-3">
            <Button onClick={() => videoUrl && window.open(videoUrl, '_blank')} className="gap-2 bg-blue-600 hover:bg-blue-700">
              <Play className="w-4 h-4" />
              {videoUrl ? 'Watch Tutorial' : 'Video Coming Soon'}
            </Button>
            {duration && <span className="text-xs text-slate-500">{duration}</span>}
          </div>
        </div>
      </div>
    </CardContent>
  </Card>
);