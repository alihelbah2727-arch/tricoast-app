import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { FileWarning, Loader2 } from 'lucide-react';

const VIDEO_PATTERN = /\.(mp4|webm|mov|m4v|ogv|ogg)$/i;

/**
 * Renders one piece of test evidence stored in private storage. Images and videos
 * have no public URL, so a short-lived signed link is requested when it is shown.
 */
export default function SignedMedia({ fileUri, name, className = 'h-20 w-20 rounded-lg border border-border' }) {
  const [url, setUrl] = useState('');
  const [state, setState] = useState('loading');
  const isVideo = VIDEO_PATTERN.test(name || '') || VIDEO_PATTERN.test(fileUri || '');

  useEffect(() => {
    let cancelled = false;
    if (!fileUri) {
      setState('failed');
      return () => { cancelled = true; };
    }
    setState('loading');
    (async () => {
      try {
        const res = await base44.integrations.Core.CreateFileSignedUrl({ file_uri: fileUri, expires_in: 900 });
        const signed = res?.signed_url || res?.data?.signed_url || '';
        if (cancelled) return;
        if (signed) {
          setUrl(signed);
          setState('ready');
        } else {
          setState('failed');
        }
      } catch (error) {
        if (!cancelled) setState('failed');
      }
    })();
    return () => { cancelled = true; };
  }, [fileUri]);

  if (state === 'loading') {
    return (
      <div className={`flex items-center justify-center bg-muted/40 ${className}`}>
        <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (state === 'failed') {
    return (
      <div className={`flex flex-col items-center justify-center gap-1 bg-muted/40 text-muted-foreground ${className}`}>
        <FileWarning className="w-4 h-4" />
        <span className="text-[10px]">Unavailable</span>
      </div>
    );
  }

  if (isVideo) {
    return <video src={url} controls playsInline preload="metadata" title={name || 'Test evidence'} className={`bg-black ${className}`} />;
  }

  return <img src={url} alt={name || 'Test evidence'} className={`bg-muted object-cover ${className}`} />;
}