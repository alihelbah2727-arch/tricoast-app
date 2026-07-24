import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Search, Wrench, Hammer, Wind, Zap, Plus } from 'lucide-react';

const TRADE_COLORS = {
  Labour: 'bg-blue-50 text-blue-700 border-blue-200',
  Plumbing: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  Electrical: 'bg-yellow-50 text-yellow-700 border-yellow-200',
  HVAC: 'bg-purple-50 text-purple-700 border-purple-200',
  Custom: 'bg-slate-50 text-slate-700 border-slate-200',
};

const TRADE_ICONS = { Labour: Hammer, Plumbing: Wrench, Electrical: Zap, HVAC: Wind, Custom: Plus };

const RENO_ORDER = [
  '3PC Bathroom',
  '4 Piece Bathroom',
  'Powder Room',
  'Basement Bath New Build',
  'Tub to Shower Conversion',
  'Tile Install',
  'Full Kitchen Renovation',
  'Miscellaneous Fees',
];

function getServiceType(service) {
  if (service.plumbing > 0) return 'Plumbing';
  if (service.electrical > 0) return 'Electrical';
  if (service.hvac > 0) return 'HVAC';
  if (service.labour > 0) return 'Labour';
  return 'Custom';
}

export default function CatalogOverviewDialog({ open, onOpenChange }) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [search, setSearch] = useState('');
  const [tradeFilter, setTradeFilter] = useState('all');
  const [renoFilter, setRenoFilter] = useState('all');

  const { data: services = [], isLoading } = useQuery({
    queryKey: ['serviceCatalog'],
    queryFn: () => base44.entities.Services.list(null, 1000),
    enabled: open,
  });

  // All reno types in construction order, then any extras alphabetically
  const renoTypes = useMemo(() => {
    const inData = new Set(services.map(s => s.renovation_type).filter(Boolean));
    const ordered = RENO_ORDER.filter(r => inData.has(r));
    const extras = [...inData].filter(r => !RENO_ORDER.includes(r)).sort();
    return ['all', ...ordered, ...extras];
  }, [services]);

  const filtered = useMemo(() => {
    return services.filter(s => {
      const serviceNum = s.service_number || '';
      if (serviceNum && serviceNum.localeCompare('10.10.11', undefined, { numeric: true }) < 0) return false;

      const type = getServiceType(s);
      if (tradeFilter !== 'all' && type !== tradeFilter) return false;
      if (renoFilter !== 'all' && s.renovation_type !== renoFilter) return false;

      if (search) {
        const q = search.toLowerCase();
        return (
          s.line_item?.toLowerCase().includes(q) ||
          s.description?.toLowerCase().includes(q) ||
          s.service_number?.toString().includes(q) ||
          s.title?.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [services, search, tradeFilter, renoFilter]);

  // Group by renovation type in construction order
  const grouped = useMemo(() => {
    const groups = {};
    filtered.forEach(s => {
      const reno = s.renovation_type || 'Other';
      if (!groups[reno]) groups[reno] = [];
      groups[reno].push(s);
    });
    // Sort each group by service_number
    Object.values(groups).forEach(arr =>
      arr.sort((a, b) => (a.service_number || '').localeCompare(b.service_number || '', undefined, { numeric: true }))
    );
    // Return groups in construction order
    const orderedKeys = RENO_ORDER.filter(r => groups[r]);
    const extraKeys = Object.keys(groups).filter(r => !RENO_ORDER.includes(r)).sort();
    return [...orderedKeys, ...extraKeys].map(key => ({ reno: key, items: groups[key] }));
  }, [filtered]);

  const colSpan = isAdmin ? 8 : 3;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Service Catalog Overview</DialogTitle>
          <DialogDescription>
            Browse all available services grouped by renovation type in construction order.
          </DialogDescription>
        </DialogHeader>

        {/* Filters */}
        <div className="flex gap-3 flex-wrap">
          <div className="relative flex-1 min-w-48">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search by name or description..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-10"
            />
          </div>
          {isAdmin && (
            <Select value={tradeFilter} onValueChange={setTradeFilter}>
              <SelectTrigger className="w-40">
                <SelectValue placeholder="Trade" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Trades</SelectItem>
                {['Labour', 'Plumbing', 'Electrical', 'HVAC', 'Custom'].map(t => (
                  <SelectItem key={t} value={t}>{t}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Select value={renoFilter} onValueChange={setRenoFilter}>
            <SelectTrigger className="w-52">
              <SelectValue placeholder="Renovation Type" />
            </SelectTrigger>
            <SelectContent>
              {renoTypes.map(r => (
                <SelectItem key={r} value={r}>{r === 'all' ? 'All Reno Types' : r}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <p className="text-xs text-muted-foreground">{filtered.length} of {services.length} services</p>

        {/* Grouped Table */}
        <ScrollArea className="flex-1 border rounded-lg">
          {isLoading ? (
            <div className="text-center py-12 text-muted-foreground text-sm">Loading catalog...</div>
          ) : grouped.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground text-sm">No services found</div>
          ) : grouped.map(({ reno, items }) => (
            <div key={reno}>
              {/* Section header */}
              <div className="sticky top-0 z-10 bg-secondary text-secondary-foreground px-4 py-2 text-xs font-semibold uppercase tracking-wider flex items-center justify-between">
                <span>{reno}</span>
                <span className="font-normal opacity-70">{items.length} services</span>
              </div>
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/20">
                    <TableHead>Service Name</TableHead>
                    <TableHead className="max-w-xs">Description</TableHead>
                    {isAdmin && (
                      <>
                        <TableHead>Trade</TableHead>
                        <TableHead className="text-right">Labour</TableHead>
                        <TableHead className="text-right">Plumbing</TableHead>
                        <TableHead className="text-right">Electrical</TableHead>
                        <TableHead className="text-right">HVAC</TableHead>
                      </>
                    )}
                    <TableHead className="text-right">Unit Price</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map(service => {
                    const type = getServiceType(service);
                    const Icon = TRADE_ICONS[type] || Plus;
                    const colorClass = TRADE_COLORS[type];
                    return (
                      <TableRow key={service.id} className="hover:bg-muted/20">
                        <TableCell className="font-medium text-sm">
                          {service.title || service.line_item}
                        </TableCell>
                        <TableCell className="max-w-xs text-xs text-muted-foreground whitespace-normal break-words">
                          {service.description || '—'}
                        </TableCell>
                        {isAdmin && (
                          <>
                            <TableCell>
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-medium ${colorClass}`}>
                                <Icon className="w-3 h-3" />{type}
                              </span>
                            </TableCell>
                            <TableCell className="text-right text-xs">{service.labour > 0 ? `$${service.labour.toFixed(2)}` : '—'}</TableCell>
                            <TableCell className="text-right text-xs">{service.plumbing > 0 ? `$${service.plumbing.toFixed(2)}` : '—'}</TableCell>
                            <TableCell className="text-right text-xs">{service.electrical > 0 ? `$${service.electrical.toFixed(2)}` : '—'}</TableCell>
                            <TableCell className="text-right text-xs">{service.hvac > 0 ? `$${service.hvac.toFixed(2)}` : '—'}</TableCell>
                          </>
                        )}
                        <TableCell className="text-right font-semibold text-sm">
                          ${(service.unit_price || 0).toFixed(2)}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          ))}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}