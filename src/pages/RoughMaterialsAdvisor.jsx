import React, { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Send, Plus, Hammer, FileText, Search, ChevronDown, ChevronRight } from 'lucide-react';
import MessageBubble from '@/components/agent/MessageBubble';
import RoughMaterialDetail from '@/components/roughmaterials/RoughMaterialDetail';
import RoughMaterialRunProgress from '@/components/roughmaterials/RoughMaterialRunProgress';
import { useRoughMaterialRun } from '@/lib/useRoughMaterialRun';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/lib/AuthContext';

const AGENT_NAME = 'rough_materials_advisor';

export default function RoughMaterialsAdvisor() {
  const [conversations, setConversations] = useState([]);
  const [activeConversation, setActiveConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [viewingReport, setViewingReport] = useState(null);
  const [selectedQuote, setSelectedQuote] = useState('');
  const [quoteSearch, setQuoteSearch] = useState('');
  const [reportSearch, setReportSearch] = useState('');
  const [sessionsCollapsed, setSessionsCollapsed] = useState(true);
  const bottomRef = useRef(null);
  const autoStarted = useRef(false);
  const startedForQuoteRef = useRef(null);
  const [runQuote, setRunQuote] = useState(null);
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const isDataAdmin = user?.role === 'data_admin';
  const isSalesManager = user?.role === 'sales_manager';
  const isPOOrderer = user?.role === 'po_orderer';
  const isFinance = user?.role === 'finance' || user?.role === 'contract_admin';
  const isSalesRep = user?.role === 'user';

  const { data: quotes = [] } = useQuery({
    queryKey: ['quotes-rough-materials'],
    queryFn: () => {
      if (!user) return [];
      const soldStatuses = { status: { $in: ['Sold', 'Sold Paid in Full'] } };
      if (isAdmin || isDataAdmin || isSalesManager || isPOOrderer || isFinance) return base44.entities.Quote.filter(soldStatuses, '-created_date', 500);
      return base44.entities.Quote.filter({ ...soldStatuses, sales_rep_email: user.email }, '-created_date', 200);
    },
    enabled: !!user,
  });

  const { data: savedReports = [] } = useQuery({
    queryKey: ['roughMaterialLists'],

    queryFn: () => base44.entities.RoughMaterialList.list('-created_date', 50),
    // No timer: a run invalidates this list when it completes, so the saved
    // lists are re-read on open and on a real change instead of every 30s.
    staleTime: 0,
    refetchOnMount: 'always',
  });

  useEffect(() => {
    loadConversations().then(async () => {
      const params = new URLSearchParams(window.location.search);
      const quoteNum = params.get('quote');
      const listParam = params.get('list');
      if (listParam) {
        setViewingReport(listParam);
        window.history.replaceState({}, '', window.location.pathname);
      } else if (quoteNum && !autoStarted.current) {
        autoStarted.current = true;
        // Generation is driven in the background, so this only needs to start the run.
        const found = await base44.entities.Quote.filter({ quote_number: quoteNum }, '-created_date', 2);
        const target = (found || [])[0];
        if (target) {
          setRunQuote({ id: target.id, quote_number: target.quote_number || quoteNum });
        } else {
          setRunError(`Quote ${quoteNum} not found`);
        }
        window.history.replaceState({}, '', window.location.pathname);
      }
    });
  }, []);

  const {
    run,
    starting: startingRun,
    error: runError,
    setError: setRunError,
    start: startRun,
    resume: resumeRun,
  } = useRoughMaterialRun({
    quote: runQuote,
    onCompleted: () => queryClient.invalidateQueries({ queryKey: ['roughMaterialLists'] }),
  });

  // Picking a quote starts its run. The run continues by itself to completion.
  useEffect(() => {
    if (!runQuote?.id || startedForQuoteRef.current === runQuote.id) return;
    startedForQuoteRef.current = runQuote.id;
    startRun('advisor', runQuote);
  }, [runQuote?.id]);

  // Show the run's own conversation in the message area; the subscription below streams it.
  useEffect(() => {
    const conversationId = run?.conversation_id;
    if (!conversationId || activeConversation?.id === conversationId) return;
    let alive = true;
    (async () => {
      try {
        const conv = await base44.agents.getConversation(conversationId);
        if (!alive) return;
        setActiveConversation(conv);
        setMessages(conv.messages || []);
        setConversations(prev => (prev.some(c => c.id === conv.id) ? prev : [conv, ...prev]));
      } catch {
        /* the progress strip still reports the run */
      }
    })();
    return () => { alive = false; };
  }, [run?.conversation_id]);

  useEffect(() => {
    if (!activeConversation) return;
    const unsub = base44.agents.subscribeToConversation(activeConversation.id, (data) => {
      setMessages(data.messages || []);
      queryClient.invalidateQueries({ queryKey: ['roughMaterialLists'] });
    });
    return unsub;
  }, [activeConversation?.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Run duration is recorded by the background driver when the list is saved.

  const loadConversations = async () => {
    const list = await base44.agents.listConversations({ agent_name: AGENT_NAME });
    setConversations(list || []);
  };

  const startNewConversation = async () => {
    setViewingReport(null);
    setSelectedQuote('');
    const conv = await base44.agents.createConversation({
      agent_name: AGENT_NAME,
      metadata: { name: `Session ${new Date().toLocaleDateString()}` },
    });
    setActiveConversation(conv);
    setMessages(conv.messages || []);
    setConversations(prev => [conv, ...prev]);
  };

  const handleQuoteSelection = async (quoteId) => {
    if (!quoteId) {
      setSelectedQuote('');
      return;
    }
    const quote = quotes.find(q => q.id === quoteId);
    if (!quote) return;
    // Selecting a quote starts its background run; the effect above drives it.
    setSelectedQuote(quoteId);
    setRunQuote({ id: quote.id, quote_number: quote.quote_number });
  };

  const selectConversation = async (conv) => {
    setViewingReport(null);
    const full = await base44.agents.getConversation(conv.id);
    setActiveConversation(full);
    setMessages(full.messages || []);
  };

  const sendMessage = async () => {
    if (!input.trim() || sending) return;
    let conv = activeConversation;
    if (!conv) {
      conv = await base44.agents.createConversation({
        agent_name: AGENT_NAME,
        metadata: { name: `Session ${new Date().toLocaleDateString()}` },
      });
      setActiveConversation(conv);
      setConversations(prev => [conv, ...prev]);
    }
    setSending(true);
    const msg = input.trim();
    setInput('');
    await base44.agents.addMessage(conv, { role: 'user', content: msg });
    setSending(false);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  return (
    <div className="flex h-[calc(100vh-64px)] overflow-hidden">
      {/* Sidebar */}
      <div className="w-60 shrink-0 border-r bg-muted/30 flex flex-col">
        <div className="p-3 border-b">
          <Button onClick={startNewConversation} className="w-full gap-2" size="sm">
            <Plus className="w-4 h-4" /> New Session
          </Button>
        </div>
        <div className="flex-1 overflow-y-auto">
          {conversations.length > 0 && (
            <div className="px-3 pt-3 pb-1">
              <button
                onClick={() => setSessionsCollapsed(v => !v)}
                className="flex items-center gap-1 w-full text-left text-[10px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors"
              >
                {sessionsCollapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                Sessions ({conversations.length})
              </button>
            </div>
          )}
          {!sessionsCollapsed && (
            <div className="divide-y">
              {conversations.map(c => (
                <button
                  key={c.id}
                  onClick={() => selectConversation(c)}
                  className={`w-full text-left px-3 py-2.5 text-xs hover:bg-muted transition-colors ${!viewingReport && activeConversation?.id === c.id ? 'bg-muted font-semibold' : ''}`}
                >
                  <p className="truncate font-medium">{c.metadata?.name || 'Session'}</p>
                  <p className="text-muted-foreground text-[10px] mt-0.5">
                    {new Date(c.created_date).toLocaleDateString()}
                  </p>
                </button>
              ))}
            </div>
          )}

          {savedReports.length > 0 && (
            <>
              <div className="px-3 pt-4 pb-1">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Saved Reports</p>
              </div>
              <div className="px-3 pb-2">
                <div className="relative">
                  <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-muted-foreground" />
                  <input
                    className="w-full pl-7 pr-2 py-1.5 border border-input rounded-md text-xs bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                    placeholder="Search reports..."
                    value={reportSearch}
                    onChange={e => setReportSearch(e.target.value)}
                  />
                </div>
              </div>
              <div className="divide-y">
                {savedReports
                  .filter(r => {
                    const s = reportSearch.toLowerCase().trim();
                    if (!s) return true;
                    return (
                      r.customer_name?.toLowerCase().includes(s) ||
                      r.quote_number?.toLowerCase().includes(s) ||
                      r.delta_summary?.toLowerCase().includes(s)
                    );
                  })
                  .map(r => (
                  <button
                    key={r.id}
                    onClick={() => { setViewingReport(r.id); setActiveConversation(null); }}
                    className={`w-full text-left px-3 py-2.5 text-xs hover:bg-muted transition-colors ${viewingReport === r.id ? 'bg-amber-50 font-semibold border-l-2 border-amber-400' : ''}`}
                  >
                    <div className="flex items-center gap-1.5">
                      <FileText className="w-3 h-3 text-amber-600 shrink-0" />
                      <p className="truncate font-medium">{r.customer_name}</p>
                      {r.is_delta && (
                        <span className="ml-auto shrink-0 px-1 py-0.5 rounded text-[9px] font-bold bg-blue-100 text-blue-700">DELTA</span>
                      )}
                    </div>
                    <p className="text-muted-foreground text-[10px] mt-0.5">
                      {r.quote_number || 'No quote'} · {r.date_created || new Date(r.created_date).toLocaleDateString()}
                    </p>
                  </button>
                ))}
              </div>
            </>
          )}

          {conversations.length === 0 && savedReports.length === 0 && (
            <p className="text-xs text-muted-foreground text-center p-4">No sessions yet</p>
          )}
        </div>
      </div>

      {/* Main area */}
      <div className="flex-1 flex flex-col min-w-0">
        {viewingReport ? (
          <RoughMaterialDetail listId={viewingReport} onBack={() => setViewingReport(null)} />
        ) : (
          <>
            <div className="border-b px-5 py-3 flex items-center gap-3 bg-card">
              <div className="w-8 h-8 rounded-lg bg-amber-100 flex items-center justify-center">
                <Hammer className="w-4 h-4 text-amber-700" />
              </div>
              <div className="flex-1">
                <h1 className="text-sm font-bold">Rough Materials Advisor</h1>
                <p className="text-xs text-muted-foreground">AI-powered rough materials selection assistant</p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              {!activeConversation && (
                <div className="flex flex-col items-center justify-center h-full text-center gap-3">
                  <div className="w-14 h-14 rounded-2xl bg-amber-100 flex items-center justify-center">
                    <Hammer className="w-7 h-7 text-amber-700" />
                  </div>
                  <div>
                    <p className="font-semibold text-sm">Ready to help with rough materials</p>
                    <p className="text-xs text-muted-foreground mt-1 max-w-xs">
                      Tell me which quote you would like a rough materials list for.
                    </p>
                  </div>
                  <div className="w-full max-w-sm mt-2">
                    <Select value={selectedQuote} onValueChange={handleQuoteSelection}>
                      <SelectTrigger className="w-full h-10 text-sm">
                        <SelectValue placeholder="Select a quote..." />
                      </SelectTrigger>
                      <SelectContent>
                        <div className="px-2 pb-2 pt-1">
                          <input
                            className="w-full border border-input rounded-md px-2 py-1 text-sm bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                            placeholder="Search quotes..."
                            value={quoteSearch}
                            onChange={e => setQuoteSearch(e.target.value)}
                            onKeyDown={e => e.stopPropagation()}
                          />
                        </div>
                        {quotes
                          .filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full')
                          .filter(q => {
                            const s = quoteSearch.toLowerCase();
                            return !s || q.quote_number?.toLowerCase().includes(s) || q.customer_name?.toLowerCase().includes(s) || q.renovation_type?.toLowerCase().includes(s);
                          })
                          .map(q => (
                            <SelectItem key={q.id} value={q.id}>
                              {q.quote_number} - {q.customer_name} ({q.renovation_type})
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Button onClick={startNewConversation} variant="outline" size="sm" className="gap-2 mt-1">
                    <Plus className="w-4 h-4" /> Start blank session
                  </Button>
                </div>
              )}
              {run && (
                <RoughMaterialRunProgress
                  run={run}
                  retrying={startingRun}
                  onRetry={() => (run.status === 'failed' ? startRun('advisor', runQuote) : resumeRun())}
                />
              )}
              {runError && <p className="text-xs text-red-600">{runError}</p>}
              {messages.map((msg, i) => (
                <MessageBubble key={i} message={msg} />
              ))}
              <div ref={bottomRef} />
            </div>

            {activeConversation && (
              <div className="border-t p-3 bg-card flex gap-2 items-end">
                <Textarea
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="e.g. 3PC bathroom, supply & install, Ontario — what rough materials do I need?"
                  className="resize-none text-sm min-h-[42px] max-h-32"
                  rows={1}
                />
                <Button onClick={sendMessage} disabled={sending || !input.trim()} size="icon" className="shrink-0">
                  <Send className="w-4 h-4" />
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}