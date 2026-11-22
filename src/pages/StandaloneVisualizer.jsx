import React from 'react';
import { useParams } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import RenovationVisualizer from '@/components/quote/RenovationVisualizer';

export default function StandaloneVisualizer() {
  const { user } = useAuth();
  const { tab } = useParams();
  const salesRepName = user?.full_name || '';

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-foreground">
          {tab === 'drawing' ? 'Design Sketch' : 'Room Visualizer'}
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