import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Building2, UserCircle } from 'lucide-react';

export default function AddTypeSelectionDialog({ open, onClose, onSelect }) {
  return (
    <Dialog open={open} onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>What would you like to add?</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-4 py-4">
          <Button
            variant="outline"
            className="h-auto p-6 flex flex-col items-center gap-3 border-2 hover:border-primary hover:bg-primary/5"
            onClick={() => onSelect('subcontractor')}
          >
            <Building2 className="w-10 h-10 text-primary" />
            <div className="text-center">
              <p className="font-semibold">Subcontractor</p>
              <p className="text-xs text-muted-foreground mt-1">Company or vendor</p>
            </div>
          </Button>
          <Button
            variant="outline"
            className="h-auto p-6 flex flex-col items-center gap-3 border-2 hover:border-primary hover:bg-primary/5"
            onClick={() => onSelect('installer')}
          >
            <UserCircle className="w-10 h-10 text-primary" />
            <div className="text-center">
              <p className="font-semibold">Installer</p>
              <p className="text-xs text-muted-foreground mt-1">Individual technician</p>
            </div>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}