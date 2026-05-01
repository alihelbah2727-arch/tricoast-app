import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Search, CalendarClock, User, MapPin, Wrench, Eye } from 'lucide-react';
import { format } from 'date-fns';

export default function SchedulingDashboard() {
  const [search, setSearch] = useState('');
  const navigate = useNavigate();

  const { data: quotes = [], isLoading } = useQuery({
    queryKey: ['scheduling-quotes'],
    queryFn: () => base44.entities.Quote.filter({ status: 'Ready for Scheduling' }, '-updated_date', 200),
  });

  const filtered = quotes.filter(q =>
    !search ||
    q.customer_name?.toLowerCase().includes(search.toLowerCase()) ||
    q.quote_number?.toLowerCase().includes(search.toLowerCase()) ||
    q.renovation_type?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div>
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-1">
          <div className="p-2.5 rounded-xl bg-teal-500/10">
            <CalendarClock className="w-5 h-5 text-teal-600" />
          </div>
          <h1 className="text-2xl font-bold">Scheduling Dashboard</h1>
        </div>
        <p className="text-sm text-muted-foreground ml-14">
          {quotes.length} project{quotes.length !== 1 ? 's' : ''} ready for scheduling
        </p>
      </div>

      {/* Search */}
      <Card className="p-4 mb-6">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search by customer, quote number, or renovation type..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
      </Card>

      {/* Content */}
      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <CalendarClock className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground font-medium">No projects ready for scheduling</p>
          <p className="text-sm text-muted-foreground mt-1">Projects will appear here once all materials are confirmed.</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map(q => (
            <Card key={q.id} className="p-5 flex flex-col gap-4 hover:shadow-md transition-shadow">
              {/* Top row */}
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-mono text-primary font-semibold">{q.quote_number}</p>
                  <h3 className="text-base font-semibold mt-0.5">{q.customer_name}</h3>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-teal-50 text-teal-700 shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-500" />
                  Ready
                </span>
              </div>

              {/* Details */}
              <div className="space-y-2 text-sm text-muted-foreground">
                {q.renovation_type && (
                  <div className="flex items-center gap-2">
                    <Wrench className="w-3.5 h-3.5 shrink-0" />
                    <span>{q.renovation_type}</span>
                  </div>
                )}
                {q.sales_rep_name && (
                  <div className="flex items-center gap-2">
                    <User className="w-3.5 h-3.5 shrink-0" />
                    <span>{q.sales_rep_name}</span>
                  </div>
                )}
                {q.region && (
                  <div className="flex items-center gap-2">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span>{q.region}</span>
                  </div>
                )}
                {q.customer_address && (
                  <div className="flex items-center gap-2">
                    <MapPin className="w-3.5 h-3.5 shrink-0 opacity-0" />
                    <span className="text-xs">{q.customer_address}</span>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="flex items-center justify-between pt-2 border-t">
                <span className="text-xs text-muted-foreground">
                  Updated {q.updated_date ? format(new Date(q.updated_date), 'MMM d, yyyy') : '—'}
                </span>
                <Button size="sm" variant="outline" className="gap-1.5 h-8 text-xs" onClick={() => navigate(`/quote/${q.id}`)}>
                  <Eye className="w-3.5 h-3.5" /> View Quote
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}