import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { ImageOff, Loader2 } from 'lucide-react';

/**
 * Renders a screenshot stored in private storage. The file has no public URL,
 * so a short-lived signed link is requested when the image is shown.
 */
export default function SignedImage({ fileUri, alt, className, onClick }) {
  const [url, setUrl] = useState('');
  const [state, setState] = useState('loading');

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
      <div className={`flex items-center justify-center bg-muted/40 ${className || 'h-24 w-24 rounded-lg'}`}>
        <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (state === 'failed') {
    return (
      <div className={`flex flex-col items-center justify-center gap-1 bg-muted/40 text-muted-foreground ${className || 'h-24 w-24 rounded-lg'}`}>
        <ImageOff className="w-4 h-4" />
        <span className="text-[10px]">Unavailable</span>
      </div>
    );
  }

  return (
    <img
      src={url}
      alt={alt || 'Bug screenshot'}
      onClick={onClick}
      className={`object-cover bg-muted ${onClick ? 'cursor-zoom-in' : ''} ${className || 'h-24 w-24 rounded-lg border border-border'}`}
    />
  );
}