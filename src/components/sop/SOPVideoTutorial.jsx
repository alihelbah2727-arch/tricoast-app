import React from 'react';
import { Play, Video } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export default function SOPVideoTutorial({ title, description, videoUrl, duration }) {
  const handlePlayVideo = () => {
    if (videoUrl) {
      window.open(videoUrl, '_blank');
    }
  };

  return (
    <Card className="mb-6 border-blue-200 bg-blue-50">
      <CardContent className="pt-6">
        <div className="flex items-start gap-4">
          <div className="w-16 h-16 rounded-lg bg-blue-500 text-white flex items-center justify-center shrink-0">
            <Video className="w-8 h-8" />
          </div>
          <div className="flex-1">
            <h4 className="text-base font-semibold text-slate-800 mb-1">{title}</h4>
            {description && (
              <p className="text-sm text-slate-600 mb-3">{description}</p>
            )}
            <div className="flex items-center gap-3">
              <Button onClick={handlePlayVideo} className="gap-2 bg-blue-600 hover:bg-blue-700">
                <Play className="w-4 h-4" />
                {videoUrl ? 'Watch Tutorial' : 'Video Coming Soon'}
              </Button>
              {duration && (
                <span className="text-xs text-slate-500">{duration}</span>
              )}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}