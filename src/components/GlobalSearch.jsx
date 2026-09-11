import React, { useState, useRef, useEffect } from 'react';
import { Search, X, User, FileText, UserCheck, HardHat } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import ScopeSlidePanel from '@/components/scheduling/ScopeSlidePanel';
import useManagerRegions from '@/lib/useManagerRegions';

export default function GlobalSearch() {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState({ customers: [], quotes: [], leads: [] });
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState({ leads: false, customers: false, quotes: false, scopes: false });
  const [scopePanelQuote, setScopePanelQuote] = useState(null);
  const searchRef = useRef(null);
  const navigate = useNavigate();
  const { user } = useAuth();
  const canSeeAll = ['admin', 'scheduling', 'po_orderer', 'finance', 'data_admin', 'sales_manager'].includes(user?.role);
  const isScheduling = ['scheduling', 'admin'].includes(user?.role);
  const schedulingOnly = user?.role === 'scheduling';
  // Sales managers: scope results to their managed regions (user.region CSV).
  const managerRegions = useManagerRegions();
  const inManagerRegion = (item) => managerRegions.length === 0 || managerRegions.includes(item.region);

  // Search customers and quotes
  const handleSearch = async (searchTerm) => {
    setQuery(searchTerm);
    
    if (!searchTerm.trim()) {
      setResults({ customers: [], quotes: [], leads: [] });
      return;
    }

    setLoading(true);
    try {
      const searchLower = searchTerm.toLowerCase();
      
      // Fetch all customers, quotes, and leads, filter client-side for partial matches
      const [allCustomers, allQuotes, allLeads] = await Promise.all([
        base44.entities.Customer.list('-created_date', 1000),
        base44.entities.Quote.list('-created_date', 2000),
        base44.entities.Lead.list('-created_date', 2000),
      ]);
      
      const matchedCustomers = allCustomers.filter(c => {
        const match = c.name?.toLowerCase().includes(searchLower) ||
          c.email?.toLowerCase().includes(searchLower) ||
          c.phone?.includes(searchTerm) ||
          c.address?.toLowerCase().includes(searchLower);
        if (!canSeeAll) return match && c.assigned_to_email === user?.email;
        return match && inManagerRegion(c);
      });
      
      const matchedQuotes = allQuotes.filter(q => {
        const match = q.quote_number?.toLowerCase().includes(searchLower) ||
          q.customer_name?.toLowerCase().includes(searchLower) ||
          q.customer_email?.toLowerCase().includes(searchLower) ||
          q.customer_address?.toLowerCase().includes(searchLower) ||
          q.customer_phone?.includes(searchTerm);
        if (!canSeeAll) return match && q.sales_rep_email === user?.email;
        return match && inManagerRegion(q);
      });
      
      const matchedLeads = allLeads.filter(l => {
        const match = l.customer_name?.toLowerCase().includes(searchLower) ||
          l.email?.toLowerCase().includes(searchLower) ||
          l.phone?.includes(searchTerm) ||
          l.address?.toLowerCase().includes(searchLower) ||
          l.lead_number?.includes(searchLower) ||
          l.booking_id?.includes(searchLower);
        if (!canSeeAll) return match && l.assigned_to_email === user?.email;
        return match && inManagerRegion(l);
      });
      
      setExpanded({ leads: false, customers: false, quotes: false });
      setResults({
        customers: matchedCustomers.slice(0, 10),
        quotes: matchedQuotes.slice(0, 10),
        leads: matchedLeads.slice(0, 10)
      });
    } catch (error) {
      console.error('Search error:', error);
      setResults({ customers: [], quotes: [], leads: [] });
    }
    setLoading(false);
  };

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (searchRef.current && !searchRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  const handleCustomerSelect = (customer) => {
    navigate(`/customers`);
    setIsOpen(false);
    setQuery('');
  };

  const handleQuoteSelect = (quote) => {
    navigate(`/quote-preview/${quote.id}`);
    setIsOpen(false);
    setQuery('');
  };

  const handleLeadSelect = (lead) => {
    navigate(`/leads?leadId=${lead.id}`);
    setIsOpen(false);
    setQuery('');
  };

  const handleScopeSelect = (quote) => {
    setScopePanelQuote(quote);
    setIsOpen(false);
    setQuery('');
  };

  const hasResults = results.customers.length > 0 || results.quotes.length > 0 || results.leads.length > 0;

  return (
    <div ref={searchRef} className="relative w-64">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-slate-400" />
        <input
          type="text"
          placeholder="Search by name, email, phone, address, lead ID..."
          value={query}
          onChange={(e) => handleSearch(e.target.value)}
          onFocus={() => setIsOpen(true)}
          className="w-full pl-9 pr-9 py-1.5 text-sm bg-slate-100 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary text-slate-900 placeholder-slate-400"
        />
        {query && (
          <button
            onClick={() => {
              setQuery('');
              setResults({ customers: [], quotes: [], leads: [] });
            }}
            className="absolute right-3 top-1/2 transform -translate-y-1/2 text-slate-400 hover:text-slate-600"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Results Dropdown */}
      {isOpen && query && (
        <div className="absolute top-full left-0 right-0 mt-2 bg-white border border-slate-200 rounded-lg shadow-lg z-50 max-h-96 overflow-y-auto">
          {loading && (
            <div className="p-4 text-center text-sm text-slate-500">Searching...</div>
          )}

          {!loading && !hasResults && (
            <div className="p-4 text-center text-sm text-slate-500">No leads, customers or quotes found</div>
          )}

          {!loading && hasResults && (
            <>
              {/* Leads Section */}
              {results.leads.length > 0 && !schedulingOnly && (
                <div>
                  <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wide">
                    Leads ({results.leads.length})
                  </div>
                  {(expanded.leads ? results.leads : results.leads.slice(0, 5)).map((lead) => (
                    <button
                      key={lead.id}
                      onClick={() => handleLeadSelect(lead)}
                      className="w-full text-left px-4 py-2 hover:bg-slate-50 border-b border-slate-100 flex items-center gap-3 transition"
                    >
                      <UserCheck className="w-4 h-4 text-slate-400" />
                      <div>
                        <div className="text-sm font-medium text-slate-900">{lead.customer_name}</div>
                        <div className="text-xs text-slate-500">
                          Lead #{lead.lead_number} • {lead.email}
                        </div>
                      </div>
                    </button>
                  ))}
                  {results.leads.length > 5 && (
                    <button onClick={() => setExpanded(p => ({ ...p, leads: !p.leads }))} className="w-full px-4 py-2 text-xs text-primary hover:bg-slate-50 border-b border-slate-100 text-left font-medium">
                      {expanded.leads ? 'Show less' : `+${results.leads.length - 5} more leads`}
                    </button>
                  )}
                </div>
              )}

              {/* Customers Section */}
              {results.customers.length > 0 && !schedulingOnly && (
                <div>
                  <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wide">
                    Customers ({results.customers.length})
                  </div>
                  {(expanded.customers ? results.customers : results.customers.slice(0, 5)).map((customer) => (
                    <button
                      key={customer.id}
                      onClick={() => handleCustomerSelect(customer)}
                      className="w-full text-left px-4 py-2 hover:bg-slate-50 border-b border-slate-100 flex items-center gap-3 transition"
                    >
                      <User className="w-4 h-4 text-slate-400" />
                      <div>
                        <div className="text-sm font-medium text-slate-900">{customer.name}</div>
                        <div className="text-xs text-slate-500">{customer.email}</div>
                      </div>
                    </button>
                  ))}
                  {results.customers.length > 5 && (
                    <button onClick={() => setExpanded(p => ({ ...p, customers: !p.customers }))} className="w-full px-4 py-2 text-xs text-primary hover:bg-slate-50 border-b border-slate-100 text-left font-medium">
                      {expanded.customers ? 'Show less' : `+${results.customers.length - 5} more customers`}
                    </button>
                  )}
                </div>
              )}

              {/* Scopes Section — scheduling role only */}
              {isScheduling && results.quotes.length > 0 && (
                <div>
                  <div className="px-4 py-2 bg-indigo-50 border-b border-indigo-100 text-xs font-semibold text-indigo-700 uppercase tracking-wide flex items-center gap-1.5">
                    <HardHat className="w-3.5 h-3.5" /> Scopes ({results.quotes.length})
                  </div>
                  {(expanded.scopes ? results.quotes : results.quotes.slice(0, 5)).map((quote) => (
                    <button
                      key={`scope-${quote.id}`}
                      onClick={() => handleScopeSelect(quote)}
                      className="w-full text-left px-4 py-2 hover:bg-indigo-50 border-b border-slate-100 flex items-center gap-3 transition"
                    >
                      <HardHat className="w-4 h-4 text-indigo-400" />
                      <div>
                        <div className="text-sm font-medium text-slate-900">
                          #{quote.quote_number} — {quote.customer_name}
                        </div>
                        <div className="text-xs text-slate-500">
                          {quote.renovation_type} · Open Scope Drawer
                        </div>
                      </div>
                    </button>
                  ))}
                  {results.quotes.length > 5 && (
                    <button onClick={() => setExpanded(p => ({ ...p, scopes: !p.scopes }))} className="w-full px-4 py-2 text-xs text-indigo-600 hover:bg-indigo-50 border-b border-slate-100 text-left font-medium">
                      {expanded.scopes ? 'Show less' : `+${results.quotes.length - 5} more scopes`}
                    </button>
                  )}
                </div>
              )}

              {/* Quotes Section */}
              {results.quotes.length > 0 && !schedulingOnly && (
                <div>
                  <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wide">
                    Quotes ({results.quotes.length})
                  </div>
                  {(expanded.quotes ? results.quotes : results.quotes.slice(0, 5)).map((quote) => (
                    <button
                      key={quote.id}
                      onClick={() => handleQuoteSelect(quote)}
                      className="w-full text-left px-4 py-2 hover:bg-slate-50 border-b border-slate-100 flex items-center gap-3 transition"
                    >
                      <FileText className="w-4 h-4 text-slate-400" />
                      <div>
                        <div className="text-sm font-medium text-slate-900">
                          #{quote.quote_number} — {quote.customer_name}
                        </div>
                        <div className="text-xs text-slate-500">
                          {quote.status} • ${quote.total?.toLocaleString() || '0'}
                        </div>
                      </div>
                    </button>
                  ))}
                  {results.quotes.length > 5 && (
                    <button onClick={() => setExpanded(p => ({ ...p, quotes: !p.quotes }))} className="w-full px-4 py-2 text-xs text-primary hover:bg-slate-50 text-left font-medium">
                      {expanded.quotes ? 'Show less' : `+${results.quotes.length - 5} more quotes`}
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {scopePanelQuote && (
        <ScopeSlidePanel
          quote={scopePanelQuote}
          materialLineItems={[]}
          onSendGeneralLabour={() => {}}
          onClose={() => setScopePanelQuote(null)}
        />
      )}
    </div>
  );
}