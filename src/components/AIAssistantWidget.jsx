import React, { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Bot, X, Send, Minimize2, MessageSquare, Loader2, Plus, ChevronLeft, Clock, AlertCircle, LifeBuoy, Mic } from 'lucide-react';
import AssistantMarkdown from '@/components/ai-assistant/AssistantMarkdown';

const TRICOAST_AGENT = 'tricoast_assistant';
const SUPPORT_AGENT = 'support_agent';

const ROLE_SUGGESTIONS = {
  admin: [
    "How many sold quotes are in the system?",
    "Summarize pending approvals",
    "Any stale leads today?",
    "Show quotes cancelled this month and reasons",
    "Which subcontractors have expired credentials?",
    "Show open support tickets",
  ],
  sales_manager: [
    "Show this week's sold quotes by rep",
    "Which leads need follow-up today?",
    "Who are the top performers this month?",
    "Show my team's conversion rate",
    "Which quotes have been pending too long?",
    "Show cancelled quotes this month with reasons",
  ],
  user: [
    "Show my open leads",
    "Which of my quotes need follow-up?",
    "What's my commission this month?",
    "Show my recently sold quotes",
    "Which leads haven't been contacted in over a week?",
    "What's my quote-to-close rate?",
  ],
  scheduling: [
    "What jobs start this week?",
    "Any missing trade scopes?",
    "Show jobs pending scheduling",
    "Which sold jobs don't have a start date yet?",
    "Any jobs with materials not yet received?",
    "Show jobs starting in the next 7 days",
  ],
  finance: [
    "Show overdue payments",
    "Summarize pending contractor invoices",
    "Which quotes are paid in full?",
    "Show commission payouts pending this month",
    "Any quotes missing payment verification?",
    "Show high-value jobs sold this month",
  ],
  po_orderer: [
    "Show pending material orders",
    "Any materials with overdue ETAs?",
    "What needs to be ordered this week?",
    "Show online orders not yet delivered",
    "Any materials flagged as required but not received?",
    "Show recently sent purchase orders",
  ],
  subcontractor: [
    "What jobs am I assigned to?",
    "Any open issues on my jobs?",
    "Show my upcoming schedule",
    "Which of my jobs start this week?",
    "Show materials I need to confirm received",
    "Any pending work logs I haven't submitted?",
  ],
  project_manager: [
    "Show jobs with open issues",
    "Any materials not yet received?",
    "What's incomplete this week?",
    "Which jobs are behind schedule?",
    "Show jobs with unresolved warranty claims",
    "Any contractor invoices pending review?",
  ],
  hr: [
    "Show employees pending onboarding",
    "Any expired credentials or badges?",
    "Show staff directory summary",
    "Which subcontractors are expiring soon?",
    "Show recently hired employees",
    "Any compliance issues I should know about?",
  ],
  default: [
    "How many sold quotes are in the system?",
    "Which leads need follow-up?",
    "Summarize pending approvals",
    "Show recently sold quotes",
    "Any open support tickets?",
  ],
};

const SUPPORT_SUGGESTIONS = [
  "I'm getting an error when saving a quote — help!",
  "How do I assign a contractor to a job?",
  "Where can I see my commissions?",
  "My lead didn't convert to a quote — what went wrong?",
  "Explain how the quote version history works",
  "Report a bug: page isn't loading",
];

// Role-specific one-click Quick Actions. Sending the prompt directly overviews
// the user's most relevant task surface without typing.
const ROLE_QUICK_ACTIONS = {
  admin: [
    { label: 'Approval Queue', prompt: 'Summarize all pending approvals and what needs attention' },
    { label: 'Stale Leads', prompt: 'Show stale leads that need follow-up today' },
    { label: 'Open Tickets', prompt: 'Show all open support tickets' },
  ],
  data_admin: [
    { label: 'Approval Queue', prompt: 'Summarize all pending approvals' },
    { label: 'Stale Leads', prompt: 'Show stale leads that need follow-up' },
    { label: 'Open Tickets', prompt: 'Show all open support tickets' },
  ],
  sales_manager: [
    { label: 'Team Snapshot', prompt: "Show my team's performance summary for this week" },
    { label: 'Pending Pipeline', prompt: 'Which quotes have been pending too long and need a nudge?' },
    { label: 'Top Performers', prompt: 'Who are the top performers this month?' },
  ],
  user: [
    { label: 'My Pipeline', prompt: 'Show my open leads and quotes needing follow-up' },
    { label: 'My Commissions', prompt: "What's my commission this month?" },
    { label: 'Recent Sold', prompt: 'Show my recently sold quotes' },
  ],
  scheduling: [
    { label: 'This Week', prompt: 'What jobs start this week?' },
    { label: 'Scope Gaps', prompt: 'Any missing trade scopes?' },
    { label: 'Pending Jobs', prompt: 'Show jobs pending scheduling' },
  ],
  finance: [
    { label: 'Overdue Payments', prompt: 'Show overdue payments' },
    { label: 'Invoice Approvals', prompt: 'Show pending contractor invoices for approval' },
    { label: 'Verification Gaps', prompt: 'Any quotes missing payment verification?' },
  ],
  po_orderer: [
    { label: 'Pending POs', prompt: 'Show pending material orders' },
    { label: 'Overdue ETAs', prompt: 'Any materials with overdue ETAs?' },
    { label: 'Order This Week', prompt: 'What needs to be ordered this week?' },
  ],
  subcontractor: [
    { label: 'My Jobs', prompt: 'What jobs am I assigned to?' },
    { label: 'Open Issues', prompt: 'Any open issues on my jobs?' },
    { label: 'Confirm Materials', prompt: 'Show materials I need to confirm received' },
  ],
  project_manager: [
    { label: 'Open Issues', prompt: 'Show jobs with open issues' },
    { label: 'Materials Check', prompt: 'Any materials not yet received?' },
    { label: 'Behind Schedule', prompt: 'Which jobs are behind schedule?' },
  ],
  hr: [
    { label: 'Onboarding', prompt: 'Show employees pending onboarding' },
    { label: 'Expiring Creds', prompt: 'Any expired credentials or badges?' },
    { label: 'Compliance', prompt: 'Any compliance issues I should know about?' },
  ],
  default: [
    { label: 'Stale Leads', prompt: 'Show stale leads that need follow-up today' },
    { label: 'Open Tickets', prompt: 'Show all open support tickets' },
  ],
};

function MessageBubble({ message }) {
  const isUser = message.role === 'user';
  const isStreaming = message.tool_calls?.some(tc => ['pending', 'running', 'in_progress'].includes(tc.status));
  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'} mb-3`}>
      {!isUser && (
        <div className="w-6 h-6 rounded-full bg-primary flex items-center justify-center mr-2 mt-0.5 shrink-0">
          <Bot className="w-3.5 h-3.5 text-white" />
        </div>
      )}
      <div className={`max-w-[82%] rounded-2xl px-3 py-2 text-sm ${
        isUser
          ? 'bg-primary text-primary-foreground rounded-tr-sm'
          : 'bg-muted text-foreground rounded-tl-sm'
      }`}>
        {isUser
          ? <p className="whitespace-pre-wrap">{message.content}</p>
          : <AssistantMarkdown content={message.content || ''} />
        }
        {isStreaming && (
          <div className="flex items-center gap-1.5 mt-1.5 text-xs text-muted-foreground">
            <Loader2 className="w-3 h-3 animate-spin" />
            Looking up data...
          </div>
        )}
      </div>
    </div>
  );
}

function ConversationList({ conversations, onSelect, onNew, loading }) {
  return (
    <div className="flex flex-col h-full">
      <div className="px-4 py-3 border-b flex items-center justify-between">
        <p className="text-sm font-semibold">Past Conversations</p>
        <button onClick={onNew} className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 font-medium">
          <Plus className="w-3.5 h-3.5" /> New
        </button>
      </div>
      <div className="flex-1 overflow-y-auto">
        {loading && <div className="flex justify-center py-8"><Loader2 className="w-4 h-4 animate-spin text-muted-foreground" /></div>}
        {!loading && conversations.length === 0 && <div className="text-center py-8 text-xs text-muted-foreground">No past conversations</div>}
        {!loading && conversations.map(conv => (
          <button key={conv.id} onClick={() => onSelect(conv)} className="w-full text-left px-4 py-3 hover:bg-muted/60 border-b border-border/50 transition-colors">
            <p className="text-sm font-medium truncate">{conv.metadata?.name || 'Conversation'}</p>
            <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
              <Clock className="w-3 h-3" />
              {new Date(conv.updated_date || conv.created_date).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
            </p>
          </button>
        ))}
      </div>
    </div>
  );
}

export default function AIAssistantWidget() {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState('chat');
  const [messages, setMessages] = useState([]);
  const [conversation, setConversation] = useState(null);
  const [conversations, setConversations] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [error, setError] = useState(null);
  const { user } = useAuth();
  const userRole = user?.role || 'default';
  const [hasUnread, setHasUnread] = useState(false);
  const [agentName, setAgentName] = useState(TRICOAST_AGENT);
  const [listening, setListening] = useState(false);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const recognitionRef = useRef(null);

  useEffect(() => {
    if (!open && messages.length > 0) {
      const last = messages[messages.length - 1];
      if (last?.role === 'assistant') setHasUnread(true);
    }
  }, [messages]);

  useEffect(() => {
    if (open) {
      setHasUnread(false);
      setTimeout(() => inputRef.current?.focus(), 150);
    }
  }, [open]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (!conversation?.id) return;
    const unsub = base44.agents.subscribeToConversation(conversation.id, (data) => {
      const msgs = data.messages || [];
      setMessages(msgs);
      const busy = msgs.some(m => m.tool_calls?.some(tc => ['pending', 'running', 'in_progress'].includes(tc.status)));
      if (!busy) setSending(false);
    });
    return () => unsub();
  }, [conversation?.id]);

  useEffect(() => {
    if (open && !conversation && !loading) {
      startNewConversation();
    }
  }, [open]);

  // Browser-native Speech-to-Text (Chrome/Safari/Edge). Initialized lazily
  // only when the widget opens, so we never allocate a SpeechRecognition
  // object on pages the user never chats on. No fallback for unsupported
  // browsers — Mic button simply hides.
  useEffect(() => {
    if (!open) return;
    const SR = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
    if (!SR) return;
    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = false;
    rec.lang = 'en-US';
    rec.onresult = (e) => {
      const transcript = Array.from(e.results).map(r => r[0].transcript).join(' ').trim();
      if (transcript) setInput(prev => (prev ? prev + ' ' : '') + transcript);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    return () => { try { recognitionRef.current?.stop(); } catch {} };
  }, [open]);

  const startNewConversation = async (agent = agentName) => {
    setLoading(true);
    setError(null);
    setMessages([]);
    setConversation(null);
    try {
      const conv = await base44.agents.createConversation({
        agent_name: agent,
        metadata: { name: `Chat · ${new Date().toLocaleDateString('en-CA')}` },
      });
      setConversation(conv);
      setMessages(conv.messages || []);
      setView('chat');
    } catch (e) {
      console.error('createConversation failed:', e);
      setError('Could not start a conversation. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const loadHistory = async () => {
    setHistoryLoading(true);
    setView('history');
    try {
      const list = await base44.agents.listConversations({ agent_name: agentName });
      setConversations(list || []);
    } catch (e) {
      console.error('listConversations failed:', e);
    } finally {
      setHistoryLoading(false);
    }
  };

  const switchAgent = (next) => {
    if (next === agentName) return;
    setAgentName(next);
    startNewConversation(next);
  };

  const selectConversation = async (conv) => {
    setLoading(true);
    setView('chat');
    try {
      const full = await base44.agents.getConversation(conv.id);
      setConversation(full);
      setMessages(full.messages || []);
    } catch (e) {
      console.error('getConversation failed:', e);
    } finally {
      setLoading(false);
    }
  };

  const sendText = async (text) => {
    const trimmed = (text || '').trim();
    if (!trimmed || sending || !conversation) return;
    setInput('');
    setListening(false);
    try { recognitionRef.current?.stop(); } catch {}
    setSending(true);
    try {
      await base44.agents.addMessage(conversation, { role: 'user', content: trimmed });
    } catch (e) {
      console.error('addMessage failed:', e);
      setSending(false);
    }
  };

  const handleSend = () => sendText(input);

  const toggleListening = () => {
    const rec = recognitionRef.current;
    if (!rec) return;
    if (listening) {
      try { rec.stop(); } catch {}
      setListening(false);
    } else {
      try { rec.start(); setListening(true); } catch {}
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };

  const suggestions = agentName === SUPPORT_AGENT ? SUPPORT_SUGGESTIONS : (ROLE_SUGGESTIONS[userRole] || ROLE_SUGGESTIONS.default);
  const quickActions = agentName === SUPPORT_AGENT ? [] : (ROLE_QUICK_ACTIONS[userRole] || ROLE_QUICK_ACTIONS.default);
  const supportsVoice = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
  const isStreaming = sending || messages.some(m => m.tool_calls?.some(tc => ['pending', 'running', 'in_progress'].includes(tc.status)));

  return (
    <>
      {/* Floating button — always visible */}
      <button
        onClick={() => setOpen(v => !v)}
        style={{ position: 'fixed', bottom: 24, right: 24, zIndex: 99999 }}
        className="w-[52px] h-[52px] bg-primary text-primary-foreground rounded-full shadow-xl hover:bg-primary/90 transition-all flex items-center justify-center print:hidden"
        title="AI Assistant"
      >
        {open ? <X className="w-5 h-5" /> : <Bot className="w-5 h-5" />}
        {!open && hasUnread && (
          <span style={{ position: 'absolute', top: 2, right: 2 }} className="w-3 h-3 bg-red-500 rounded-full border-2 border-white" />
        )}
      </button>

      {/* Chat window */}
      {open && (
        <div
          style={{ position: 'fixed', bottom: 88, right: 24, zIndex: 99998, width: 370, height: 540 }}
          className="bg-white rounded-2xl shadow-2xl border border-border flex flex-col overflow-hidden print:hidden"
        >
          {/* Header */}
          <div className="bg-secondary text-secondary-foreground px-4 py-3 flex items-center gap-2.5 shrink-0">
            {view === 'history' ? (
              <button onClick={() => setView('chat')} className="text-secondary-foreground/60 hover:text-secondary-foreground">
                <ChevronLeft className="w-5 h-5" />
              </button>
            ) : (
              <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4 text-white" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold">{agentName === SUPPORT_AGENT ? 'Tech Support' : 'Tri Coast Assistant'}</p>
              <p className="text-xs text-secondary-foreground/60">AI-powered · Always available</p>
            </div>
            <div className="flex items-center gap-2">
              {view === 'chat' && (
                <>
                  <button
                    onClick={() => switchAgent(agentName === TRICOAST_AGENT ? SUPPORT_AGENT : TRICOAST_AGENT)}
                    title={agentName === TRICOAST_AGENT ? 'Switch to Tech Support' : 'Switch to Assistant'}
                    className={agentName === SUPPORT_AGENT ? 'text-primary hover:text-primary/80' : 'text-secondary-foreground/50 hover:text-secondary-foreground'}
                  >
                    <LifeBuoy className="w-4 h-4" />
                  </button>
                  <button onClick={loadHistory} title="History" className="text-secondary-foreground/50 hover:text-secondary-foreground">
                    <Clock className="w-4 h-4" />
                  </button>
                  <button onClick={() => startNewConversation()} title="New chat" className="text-secondary-foreground/50 hover:text-secondary-foreground">
                    <Plus className="w-4 h-4" />
                  </button>
                </>
              )}
              <button onClick={() => setOpen(false)} className="text-secondary-foreground/50 hover:text-secondary-foreground">
                <Minimize2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {view === 'chat' && quickActions.length > 0 && !loading && !error && (
            <div className="flex gap-1.5 overflow-x-auto px-3 py-2 border-b bg-muted/30 shrink-0" style={{ scrollbarWidth: 'thin' }}>
              {quickActions.map(qa => (
                <button
                  key={qa.label}
                  onClick={() => sendText(qa.prompt)}
                  disabled={isStreaming}
                  className="shrink-0 text-xs px-2.5 py-1 rounded-full bg-primary/10 text-primary hover:bg-primary/20 disabled:opacity-40 transition-colors whitespace-nowrap"
                >
                  {qa.label}
                </button>
              ))}
            </div>
          )}

          {view === 'history' ? (
            <ConversationList conversations={conversations} loading={historyLoading} onSelect={selectConversation} onNew={startNewConversation} />
          ) : (
            <>
              <div className="flex-1 overflow-y-auto p-4">
                {loading && (
                  <div className="flex justify-center items-center h-full">
                    <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                  </div>
                )}
                {!loading && error && (
                  <div className="flex flex-col items-center justify-center h-full gap-3 text-center px-4">
                    <AlertCircle className="w-8 h-8 text-destructive" />
                    <p className="text-sm text-muted-foreground">{error}</p>
                    <button onClick={startNewConversation} className="text-xs text-primary underline">Try again</button>
                  </div>
                )}
                {!loading && !error && messages.length === 0 && (
                  <div className="flex flex-col items-center justify-center h-full text-center gap-3 px-4">
                    <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
                      <MessageSquare className="w-6 h-6 text-primary" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">How can I help?</p>
                      <p className="text-xs text-muted-foreground mt-1">{agentName === SUPPORT_AGENT ? "Describe the issue you're experiencing — I'll help you troubleshoot, explain a feature, or report a bug." : 'Ask about quotes, jobs, customers, scheduling, commissions, or anything about the business.'}</p>
                    </div>
                    <div className="flex flex-col gap-1.5 w-full mt-1">
                      {suggestions.map(s => (
                        <button
                          key={s}
                          onClick={() => { setInput(s); setTimeout(() => inputRef.current?.focus(), 50); }}
                          className="text-xs text-left px-3 py-2 bg-muted hover:bg-muted/70 rounded-lg text-muted-foreground hover:text-foreground transition-colors"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {!loading && !error && messages.map((msg, idx) => (
                  <MessageBubble key={idx} message={msg} />
                ))}
                <div ref={messagesEndRef} />
              </div>

              <div className="border-t p-3 shrink-0">
                <div className="flex items-end gap-2">
                  <textarea
                    ref={inputRef}
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder={listening ? "Listening…" : "Ask anything…"}
                    rows={1}
                    disabled={isStreaming || loading || !!error}
                    className="flex-1 resize-none text-sm border border-input rounded-xl px-3 py-2 focus:outline-none focus:ring-1 focus:ring-ring bg-background max-h-24 disabled:opacity-50"
                    style={{ lineHeight: '1.4' }}
                  />
                  {supportsVoice && (
                    <button
                      type="button"
                      onClick={toggleListening}
                      title={listening ? 'Stop listening' : 'Speak to type'}
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-all ${
                        listening
                          ? 'bg-red-500 text-white animate-pulse'
                          : 'bg-muted text-muted-foreground hover:bg-muted/70'
                      }`}
                    >
                      <Mic className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    onClick={handleSend}
                    disabled={!input.trim() || isStreaming || loading || !!error}
                    className="w-8 h-8 bg-primary text-primary-foreground rounded-xl flex items-center justify-center hover:bg-primary/90 disabled:opacity-40 transition-all shrink-0"
                  >
                    {isStreaming ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}