import React from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Lock, FileText, Shield } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function SecuritySettings() {

  return (
    <Card className="p-6">
      <div className="flex items-center gap-3 mb-6">
        <div className="p-2 rounded-lg bg-primary/10">
          <Shield className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h2 className="text-lg font-semibold">Security Overview</h2>
          <p className="text-sm text-muted-foreground">
            Role-based PIN authentication is active
          </p>
        </div>
      </div>

      <div className="space-y-4">
        <div className="p-4 bg-muted/50 rounded-lg">
          <h3 className="text-sm font-semibold mb-2">Authentication Flow</h3>
          <p className="text-sm text-muted-foreground">
            Users authenticate with their role-specific PIN after login. Each role (admin, consultant, project_manager, finance, scheduling, purchase_orderer) has its own unique PIN configured in the Role-Based PIN Management section above.
          </p>
        </div>

        <div className="p-4 bg-muted/50 rounded-lg">
          <h3 className="text-sm font-semibold mb-2">Security Features</h3>
          <ul className="text-sm text-muted-foreground list-disc list-inside space-y-1">
            <li>Role-specific PIN verification</li>
            <li>Automatic lockout after failed attempts</li>
            <li>Security audit logging</li>
            <li>Admin-controlled PIN management</li>
          </ul>
        </div>

        <div className="flex gap-2">
          <Link to="/security-logs">
            <Button variant="outline" className="gap-2">
              <FileText className="w-4 h-4" />
              View Security Activity Logs
            </Button>
          </Link>
        </div>
      </div>
    </Card>
  );
}