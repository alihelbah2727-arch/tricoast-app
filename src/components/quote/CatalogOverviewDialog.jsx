import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Search, Wrench, Hammer, Wind, Zap, Plus, ChevronDown, ChevronRight } from 'lucide-react';

const TRADE_COLORS = {
  Labour: 'bg-blue-50 text-blue-700 border-blue-200',
  Plumbing: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  Electrical: 'bg-yellow-50 text-yellow-700 border-yellow-200',
  HVAC: 'bg-purple-50 text-purple-700 border-purple-200',
  Custom: 'bg-slate-50 text-slate-700 border-slate-200',
};

const TRADE_ICONS = { Labour: Hammer, Plumbing: Wrench, Electrical: Zap, HVAC: Wind, Custom: Plus };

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
  const [expandedRows, setExpandedRows] = useState(new Set());

  const toggleRow = (id) => {
    setExpandedRows(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const { data: services = [], isLoading } = useQuery({
    queryKey: ['serviceCatalog'],
    queryFn: () => base44.entities.Services.list(null, 1000),
    enabled: open,
  });

  const renoTypes = useMemo(() => {
    const types = new Set(services.map(s => s.renovation_type).filter(Boolean));
    return ['all', ...Array.from(types).sort()];
  }, [services]);

  const filtered = useMemo(() => {
    return services
      .filter(s => {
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
      })
      .sort((a, b) => {
        const renoA = a.renovation_type || 'zzz';
        const renoB = b.renovation_type || 'zzz';
        if (renoA !== renoB) return renoA.localeCompare(renoB);

        // Construction phase order for section titles
        const TITLE_ORDER = [
          'Demolition',
          'Disposal',
          'Structural / Door Install',
          'Framing / drywall',
          'Plumbing',
          'Plummbing - Existing',
          'Electrical',
          'HVAC',
          'Drywall / Tape',
          'Tub / Shower Area',
          'Tub/Shower Area 3Pc',
          'Tub/Shower Area 4Pc',
          'Tub to Shower Conversion',
          'Floor and Wall Install',
          'Flooring / Trim / Doors',
          'Backsplash',
          'Kitchen Installation',
          'Appliances',
          'Laundry room',
          'Stairs',
          'Painting',
          'Powder Room',
          'Shower Glass Options',
          'Add ons / Custom Finishes',
          'Add ons / custom finishes',
          'Miscellaneous Fees',
          'Permits',
        ];
        const idxA = TITLE_ORDER.indexOf(a.title || '');
        const idxB = TITLE_ORDER.indexOf(b.title || '');
        const orderA = idxA === -1 ? 999 : idxA;
        const orderB = idxB === -1 ? 999 : idxB;
        if (orderA !== orderB) return orderA - orderB;
        return (a.line_item || '').localeCompare(b.line_item || '');
      });
  }, [services, search, tradeFilter, renoFilter]);

  const totalCols = isAdmin ? 8 : 4;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl h-[85vh] flex flex-col gap-3">
        <DialogHeader>
          <DialogTitle>Service Catalog Overview</DialogTitle>
          <DialogDescription>
            Browse all available services across trades and renovation types.
          </DialogDescription>
        </DialogHeader>

        {/* Filters */}
        <div className="flex gap-3 flex-wrap flex-shrink-0">
          <div className="relative flex-1 min-w-48">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search by name, description, or number..."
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

        <p className="text-xs text-muted-foreground flex-shrink-0">{filtered.length} of {services.length} services</p>

        {/* Table */}
        <div className="flex-1 border rounded-lg overflow-y-auto min-h-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/30 sticky top-0 z-10">
                <TableHead className="w-8" />
                <TableHead>Service Name</TableHead>
                <TableHead>Renovation Type</TableHead>
                {isAdmin && <TableHead>Trade</TableHead>}
                {isAdmin && (
                  <>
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
              {isLoading ? (
                <tr><td colSpan={totalCols} className="text-center py-8 text-muted-foreground text-sm">Loading catalog...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={totalCols} className="text-center py-8 text-muted-foreground text-sm">No services found</td></tr>
              ) : filtered.map(service => {
                const type = getServiceType(service);
                const Icon = TRADE_ICONS[type] || Plus;
                const colorClass = TRADE_COLORS[type];
                const isExpanded = expandedRows.has(service.id);
                const hasDetails = service.description || service.labour_description ||
                  service.plumbing_description || service.electrical_description || service.hvac_description;

                return (
                  <React.Fragment key={service.id}>
                    <TableRow
                      className="hover:bg-muted/20 cursor-pointer"
                      onClick={() => hasDetails && toggleRow(service.id)}
                    >
                      <TableCell className="w-8 pr-0">
                        {hasDetails ? (
                          isExpanded
                            ? <ChevronDown className="w-4 h-4 text-muted-foreground" />
                            : <ChevronRight className="w-4 h-4 text-muted-foreground" />
                        ) : null}
                      </TableCell>
                      <TableCell className="font-medium text-sm">
                        {service.title || service.line_item}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {service.renovation_type || '—'}
                      </TableCell>
                      {isAdmin && (
                        <TableCell>
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-medium ${colorClass}`}>
                            <Icon className="w-3 h-3" />
                            {type}
                          </span>
                        </TableCell>
                      )}
                      {isAdmin && (
                        <>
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

                    {isExpanded && hasDetails && (
                      <tr className="bg-muted/10">
                        <td colSpan={totalCols} className="px-6 pb-4 pt-2">
                          <div className="space-y-2 text-xs text-muted-foreground">
                            {service.description && (
                              <div>
                                <span className="font-semibold text-foreground">Description: </span>
                                {service.description}
                              </div>
                            )}
                            {service.labour_description && (
                              <div>
                                <span className="font-semibold text-blue-700">Labour: </span>
                                {service.labour_description}
                              </div>
                            )}
                            {service.plumbing_description && (
                              <div>
                                <span className="font-semibold text-cyan-700">Plumbing: </span>
                                {service.plumbing_description}
                              </div>
                            )}
                            {service.electrical_description && (
                              <div>
                                <span className="font-semibold text-yellow-700">Electrical: </span>
                                {service.electrical_description}
                              </div>
                            )}
                            {service.hvac_description && (
                              <div>
                                <span className="font-semibold text-purple-700">HVAC: </span>
                                {service.hvac_description}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </DialogContent>
    </Dialog>
  );
}