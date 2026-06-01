import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import RenovationVisualizer from '@/components/quote/RenovationVisualizer';

export default function StandaloneVisualizer() {
  const { tab } = useParams();
  const [salesRepName, setSalesRepName] = useState('');

  useEffect(() => {
    base44.auth.me().then(u => setSalesRepName(u?.full_name || ''));
  }, []);

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-foreground">
          {tab === 'drawing' ? 'Design Sketch' : 'Photo Visualizer'}
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Generate AI-powered renovation visuals and send them to clients
        </p>
      </div>
      <RenovationVisualizer
        quoteId={null}
        customerEmail={null}
        customerName={null}
        salesRepName={salesRepName}
        defaultTab={tab === 'drawing' ? 'drawing' : 'photo'}
      />
    </div>
  );
}