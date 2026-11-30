import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { format } from 'date-fns';
import { AlertCircle, CheckCircle2, Clock, MessagesSquare } from 'lucide-react';
import TicketChatDialog from '@/components/support/TicketChatDialog';

const STATUS_CONFIG = {
  open: { color: 'bg-blue-50 text-blue-700', icon: Clock, label: 'Open' },
  in_progress: { color: 'bg-amber-50 text-amber-700', icon: Clock, label: 'In Progress' },
  resolved: { color: 'bg-emerald-50 text-emerald-700', icon: CheckCircle2, label: 'Resolved' },
};

export default function TicketList({ userEmail, userName }) {
  const [chatTicket, setChatTicket] = useState(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const chatParam = searchParams.get('chat');

  const { data: tickets = [], isLoading } = useQuery({
    queryKey: ['support-tickets', userEmail],
    queryFn: () => base44.entities.SupportTicket.filter({ reporter_email: userEmail }, '-created_date', 20),
    enabled: !!userEmail,
  });

  // Arriving from a chat popup: open that ticket's chat thread straight away.
  useEffect(() => {
    if (!chatParam || isLoading) return;
    const match = tickets.find(t => t.id === chatParam);
    if (match) {
      setChatTicket(match);
    } else {
      base44.entities.SupportTicket.get(chatParam)
        .then(ticket => ticket && setChatTicket(ticket))
        .catch(() => {});
    }
    const next = new URLSearchParams(searchParams);
    next.delete('chat');
    setSearchParams(next, { replace: true });
  }, [chatParam, isLoading, tickets]);

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  if (tickets.length === 0) {
    return (
      <Card className="p-8">
        <div className="flex flex-col items-center justify-center text-center">
          <AlertCircle className="w-12 h-12 text-muted-foreground mb-3" />
          <h3 className="font-semibold text-lg">No Support Tickets</h3>
          <p className="text-muted-foreground text-sm mt-1">You haven't submitted any support tickets yet.</p>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      {tickets.map(ticket => {
        const statusConfig = STATUS_CONFIG[ticket.status] || STATUS_CONFIG.open;
        const StatusIcon = statusConfig.icon;

        return (
          <Card key={ticket.id} className="p-4 hover:bg-muted/20 transition-colors">
            <div className="flex items-start justify-between gap-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <StatusIcon className={`w-3.5 h-3.5 ${ticket.status === 'resolved' ? 'text-emerald-600' : 'text-amber-600'}`} />
                  <Badge className={statusConfig.color}>{statusConfig.label}</Badge>
                  {ticket.category && (
                    <Badge variant="outline" className="text-xs">
                      {ticket.category}
                    </Badge>
                  )}
                </div>
                <p className="text-sm text-gray-700 break-words">{ticket.message}</p>
                <p className="text-xs text-muted-foreground mt-2">
                  {ticket.created_date ? format(new Date(ticket.created_date), 'MMM d, yyyy h:mm a') : 'Unknown date'}
                </p>
              </div>
              <Button variant="outline" size="sm" className="gap-1.5 shrink-0" onClick={() => setChatTicket(ticket)}>
                <MessagesSquare className="w-3.5 h-3.5" />
                Chat
              </Button>
            </div>
          </Card>
        );
      })}

      <TicketChatDialog
        ticket={chatTicket}
        reporterName={chatTicket?.reporter_name || userName}
        reporterEmail={chatTicket?.reporter_email || userEmail}
        open={!!chatTicket}
        onOpenChange={(v) => { if (!v) setChatTicket(null); }}
      />
    </div>
  );
}