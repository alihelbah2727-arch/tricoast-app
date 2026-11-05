import React, { useState, useRef, useEffect, lazy, Suspense } from 'react';
import { Search, X, User, FileText, UserCheck, HardHat } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import QuoteArchiveBadge from '@/components/quote/QuoteArchiveBadge';

// Lazy-load the scope panel — it's a heavy scheduling component only used
// when a scheduling-role user searches and clicks a scope result. Keeping it
// out of the main bundle avoids loading scheduling code for every user.
const ScopeSlidePanel = lazy(() => import('@/components/scheduling/ScopeSlidePanel'));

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

  // Search customers and quotes
  const requestIdRef = useRef(0);
  const debounceRef = useRef(null);

  const handleSearch = (searchTerm) => {
    setQuery(searchTerm);
    clearTimeout(debounceRef.current);

    if (!searchTerm.trim()) {
      requestIdRef.current += 1;
      setLoading(false);
      setResults({ customers: [], quotes: [], leads: [] });
      return;
    }

    setLoading(true);
    debounceRef.current = setTimeout(() => runSearch(searchTerm), 250);
  };

  const runSearch = async (searchTerm) => {
    const requestId = ++requestIdRef.current;
    try {
      const term = searchTerm.trim();
      const rx = { $regex: term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
      const opts = { sort: '-created_date', limit: 10 };

      const customerQuery = { $or: [{ name: rx }, { email: rx }, { phone: rx }, { address: rx }] };
      const quoteSearchOr = [{ quote_number: rx }, { customer_name: rx }, { customer_email: rx }, { customer_address: rx }, { customer_phone: rx }];
      const quoteQuery = { $or: quoteSearchOr };
      const leadQuery = { $or: [{ customer_name: rx }, { email: rx }, { phone: rx }, { address: rx }, { lead_number: rx }, { booking_id: rx }] };

      // Archived, auto-archived and trashed quotes stay findable, so the search
      // also reads that slice — otherwise a full page of active matches could push
      // an archived match out of the results entirely.
      const archivedQuoteQuery = {
        $and: [
          { $or: quoteSearchOr },
          { $or: [{ is_deleted: true }, { lifecycle_state: { $in: ['archived', 'trashed'] } }, { manually_archived: true }] },
        ],
      };

      if (!canSeeAll) {
        customerQuery.assigned_to_email = user?.email;
        quoteQuery.sales_rep_email = user?.email;
        leadQuery.assigned_to_email = user?.email;
        archivedQuoteQuery.sales_rep_email = user?.email;
      }

      const [customerPage, quotePage, leadPage, archivedQuotePage] = await Promise.all([
        base44.entities.Customer.filter(customerQuery, opts),
        base44.entities.Quote.filter(quoteQuery, opts),
        base44.entities.Lead.filter(leadQuery, opts),
        base44.entities.Quote.filter(archivedQuoteQuery, { sort: '-created_date', limit: 5 }),
      ]);

      if (requestId !== requestIdRef.current) return;
      setExpanded({ leads: false, customers: false, quotes: false, scopes: false });
      const activeQuotes = quotePage.items || [];
      const archivedQuotes = (archivedQuotePage.items || []).filter(
        (q) => !activeQuotes.some((a) => a.id === q.id)
      );
      setResults({
        customers: customerPage.items || [],
        quotes: [...activeQuotes, ...archivedQuotes],
        leads: leadPage.items || [],
      });
    } catch (error) {
      console.error('Search error:', error);
      if (requestId !== requestIdRef.current) return;
      setResults({ customers: [], quotes: [], leads: [] });
    }
    if (requestId === requestIdRef.current) setLoading(false);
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
            onClick={() => handleSearch('')}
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
                        <div className="text-xs text-slate-500 flex items-center gap-1.5 flex-wrap">
                          <span>{quote.renovation_type} · Open Scope Drawer</span>
                          <QuoteArchiveBadge quote={quote} />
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
                        <div className="text-xs text-slate-500 flex items-center gap-1.5 flex-wrap">
                          <span>{quote.status} • ${quote.total?.toLocaleString() || '0'}</span>
                          <QuoteArchiveBadge quote={quote} />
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
        <Suspense fallback={null}>
          <ScopeSlidePanel
            quote={scopePanelQuote}
            materialLineItems={[]}
            onSendGeneralLabour={() => {}}
            onClose={() => setScopePanelQuote(null)}
          />
        </Suspense>
      )}
    </div>
  );
}