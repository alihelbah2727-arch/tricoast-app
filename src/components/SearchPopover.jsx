import React, { useEffect, useRef } from 'react';
import { Search } from 'lucide-react';
import GlobalSearch from '@/components/GlobalSearch';

export default function SearchPopover() {
  const [open, setOpen] = React.useState(false);
  const containerRef = useRef(null);
  const triggerRef = useRef(null);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const handler = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open]);

  // Auto-focus the search input when the popover opens
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      const input = containerRef.current?.querySelector('input');
      if (input) input.focus();
    }, 30);
    return () => clearTimeout(t);
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        title="Search customers, quotes, leads"
        onClick={() => setOpen(v => !v)}
        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-sm font-medium text-slate-200 hover:bg-white/10 transition-colors"
      >
        <Search className="w-4 h-4" />
        <span className="hidden xl:inline">Search</span>
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-2 w-[24rem] max-w-[calc(100vw-2rem)] bg-white rounded-lg shadow-2xl border border-slate-200 p-2 z-50">
          <GlobalSearch />
        </div>
      )}
    </div>
  );
}