import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Scale, FileText } from 'lucide-react';

export default function LegalPage() {
  const navigate = useNavigate();

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => navigate('/hr')}>
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <div>
          <h1 className="text-2xl font-bold">Documents & Legal</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Employment contracts, NDAs, policies, and legal documentation.</p>
        </div>
      </div>

      <div className="bg-card border rounded-xl p-12 text-center">
        <Scale className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
        <h3 className="text-lg font-semibold mb-2">Legal & HR Resources</h3>
        <p className="text-muted-foreground text-sm max-w-md mx-auto">
          Centralized repository for employment contracts, NDAs, policies, and other legal HR documentation. Documents are managed within individual employee profiles.
        </p>
      </div>
    </div>
  );
}