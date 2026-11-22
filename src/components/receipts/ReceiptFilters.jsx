import React from 'react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Search } from 'lucide-react';

const CATEGORIES = ['All', 'Materials', 'Tools', 'Labour', 'Travel', 'Office', 'Other'];

export default function ReceiptFilters({ filters, setFilters }) {
  return (
    <div className="flex flex-wrap gap-3 mb-4">
      <div className="relative flex-1 min-w-[180px]">
        <Search className="absolute left-2.5 top-2.5 w-4 h-4 text-muted-foreground" />
        <Input
          placeholder="Search vendor..."
          value={filters.search}
          onChange={e => setFilters(f => ({ ...f, search: e.target.value }))}
          className="pl-8"
        />
      </div>
      <Select value={filters.category} onValueChange={val => setFilters(f => ({ ...f, category: val }))}>
        <SelectTrigger className="w-36">
          <SelectValue placeholder="Category" />
        </SelectTrigger>
        <SelectContent>
          {CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
        </SelectContent>
      </Select>
      <Select value={filters.sortBy} onValueChange={val => setFilters(f => ({ ...f, sortBy: val }))}>
        <SelectTrigger className="w-40">
          <SelectValue placeholder="Sort by" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="date_desc">Date (Newest)</SelectItem>
          <SelectItem value="date_asc">Date (Oldest)</SelectItem>
          <SelectItem value="total_desc">Total (High→Low)</SelectItem>
          <SelectItem value="total_asc">Total (Low→High)</SelectItem>
          <SelectItem value="vendor">Vendor (A→Z)</SelectItem>
        </SelectContent>
      </Select>
      <Input
        type="date"
        value={filters.dateFrom}
        onChange={e => setFilters(f => ({ ...f, dateFrom: e.target.value }))}
        className="w-36"
        placeholder="From date"
      />
      <Input
        type="date"
        value={filters.dateTo}
        onChange={e => setFilters(f => ({ ...f, dateTo: e.target.value }))}
        className="w-36"
        placeholder="To date"
      />
    </div>
  );
}