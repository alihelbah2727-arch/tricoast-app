import React, { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { Bot, X, Send, Minimize2, MessageSquare, Loader2, Plus, ChevronLeft, Clock } from 'lucide-react';
import ReactMarkdown from 'react-markdown';

const AGENT_NAME = 'tricoast_assistant';

const ROLE_SUGGESTIONS = {
  admin:          ["Show today's sold quotes", "Summarize pending approvals", "Any stale leads today?"],
  sales_manager:  ["Show this week's sold quotes by rep", "Which leads need follow-up?", "Top performers this month?"],
  user:           ["Show my open leads", "Which of my quotes need follow-up?", "What's my commission this month?"],
  scheduling:     ["What jobs start this week?", "Any missing trade scopes?", "Show jobs pending scheduling"],
  finance:        ["Show overdue payments", "Summarize pending contractor invoices", "Which quotes are paid in full?"],
  po_orderer:     ["Show pending material orders", "Any materials with overdue ETAs?", "What needs to be ordered?"],
  subcontractor:  ["What jobs am I assigned to?", "Any open issues on my jobs?", "Show my upcoming schedule"],
  project_manager:["Show jobs with open issues", "Any materials not yet received?", "What's incomplete this week?"],
  hr:             ["Show employees pending onboarding", "Any expired credentials?", "Show staff directory summary"],
  default:        ["Show today's sold quotes", "Which leads need follow-up?", "Summarize pending approvals"],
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
          : <ReactMarkdown className="prose prose-sm max-w-none text-sm [&_p]:mb-1 [&_ul]:mt-1 [&_li]:text-sm [&_strong]:font-semibold">{message.content || ''}</ReactMarkdown>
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
        <button
          onClick={onNew}
          className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 font-medium"
        >
          <Plus className="w-3.5 h-3.5" /> New
        </button>
      </div>
      <div className="flex-1 overflow-y-auto">
        {loading && (
          <div className="flex justify-center py-8"><Loader2 className="w-4 h-4 animate-spin text-muted-foreground" /></div>
        )}
        {!loading && conversations.length === 0 && (
          <div className="text-center py-8 text-xs text-muted-foreground">No past conversations</div>
        )}
        {!loading && conversations.map(conv => (
          <button
            key={conv.id}
            onClick={() => onSelect(conv)}
            className="w-full text-left px-4 py-3 hover:bg-muted/60 border-b border-border/50 transition-colors"
          >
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
  const [view, setView] = useState('chat'); // 'chat' | 'history'
  const [messages, setMessages] = useState([]);
  const [conversation, setConversation] = useState(null);
  const [conversations, setConversations] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [userRole, setUserRole] = useState('default');
  const [hasUnread, setHasUnread] = useState(false);
  const [lastSeenCount, setLastSeenCount] = useState(0);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  // Load user role on mount
  useEffect(() => {
    base44.auth.me().then(u => {
      if (u?.role) setUserRole(u.role);
    }).catch(() => {});
  }, []);

  // Track unread when closed and new assistant messages arrive
  useEffect(() => {
    if (!open && messages.length > lastSeenCount) {
      const lastMsg = messages[messages.length - 1];
      if (lastMsg?.role === 'assistant') setHasUnread(true);
    }
  }, [messages, open]);

  // Clear unread when opened
  useEffect(() => {
    if (open) {
      setHasUnread(false);
      setLastSeenCount(messages.length);
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [open]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Subscribe to active conversation
  useEffect(() => {
    if (!conversation?.id) return;
    const unsubscribe = base44.agents.subscribeToConversation(conversation.id, (data) => {
      const msgs = data.messages || [];
      setMessages(msgs);
      const hasActive = msgs.some(m => m.tool_calls?.some(tc => ['pending', 'running', 'in_progress'].includes(tc.status)));
      if (!hasActive) setSending(false);
    });
    return () => unsubscribe();
  }, [conversation?.id]);

  // Init: start fresh conversation when first opened
  useEffect(() => {
    if (open && !conversation) {
      startNewConversation();
    }
  }, [open]);

  const startNewConversation = async () => {
    setLoading(true);
    setMessages([]);
    try {
      const conv = await base44.agents.createConversation({
        agent_name: AGENT_NAME,
        metadata: { name: `Chat · ${new Date().toLocaleDateString('en-CA')}` },
      });
      setConversation(conv);
      setMessages(conv.messages || []);
      setView('chat');
    } catch (e) {
      console.error('Failed to start conversation:', e);
    } finally {
      setLoading(false);
    }
  };

  const loadHistory = async () => {
    setHistoryLoading(true);
    setView('history');
    try {
      const list = await base44.agents.listConversations({ agent_name: AGENT_NAME });
      setConversations(list || []);
    } catch (e) {
      console.error('Failed to load history:', e);
    } finally {
      setHistoryLoading(false);
    }
  };

  const selectConversation = async (conv) => {
    setLoading(true);
    setView('chat');
    try {
      const full = await base44.agents.getConversation(conv.id);
      setConversation(full);
      setMessages(full.messages || []);
    } catch (e) {
      console.error('Failed to load conversation:', e);
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async () => {
    if (!input.trim() || sending || !conversation) return;
    const text = input.trim();
    setInput('');
    setSending(true);
    try {
      await base44.agents.addMessage(conversation, { role: 'user', content: text });
    } catch (e) {
      console.error('Send error:', e);
      setSending(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const suggestions = ROLE_SUGGESTIONS[userRole] || ROLE_SUGGESTIONS.default;
  const isStreaming = sending || messages.some(m => m.tool_calls?.some(tc => ['pending', 'running', 'in_progress'].includes(tc.status)));

  return (
    <>
      {/* Floating button */}
      <button
        onClick={() => setOpen(v => !v)}
        className="print-hide fixed bottom-6 right-6 z-[9999] w-[52px] h-[52px] bg-primary text-primary-foreground rounded-full shadow-lg hover:bg-primary/90 transition-all flex items-center justify-center relative"
        title="AI Assistant"
      >
        {open ? <X className="w-5 h-5" /> : <Bot className="w-5 h-5" />}
        {!open && hasUnread && (
          <span className="absolute top-0.5 right-0.5 w-3 h-3 bg-red-500 rounded-full border-2 border-white" />
        )}
      </button>

      {/* Chat window */}
      {open && (
        <div className="print-hide fixed bottom-20 right-6 z-[9998] w-[370px] h-[540px] bg-white rounded-2xl shadow-2xl border border-border flex flex-col overflow-hidden">
          {/* Header */}
          <div className="bg-secondary text-secondary-foreground px-4 py-3 flex items-center gap-2.5 shrink-0">
            {view === 'history' ? (
              <button onClick={() => setView('chat')} className="text-secondary-foreground/60 hover:text-secondary-foreground transition-colors">
                <ChevronLeft className="w-5 h-5" />
              </button>
            ) : (
              <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4 text-white" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold">Tri Coast Assistant</p>
              <p className="text-xs text-secondary-foreground/60">AI-powered · Always available</p>
            </div>
            <div className="flex items-center gap-2">
              {view === 'chat' && (
                <>
                  <button onClick={loadHistory} title="History" className="text-secondary-foreground/50 hover:text-secondary-foreground transition-colors">
                    <Clock className="w-4 h-4" />
                  </button>
                  <button onClick={startNewConversation} title="New chat" className="text-secondary-foreground/50 hover:text-secondary-foreground transition-colors">
                    <Plus className="w-4 h-4" />
                  </button>
                </>
              )}
              <button onClick={() => setOpen(false)} className="text-secondary-foreground/50 hover:text-secondary-foreground transition-colors">
                <Minimize2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Body */}
          {view === 'history' ? (
            <ConversationList
              conversations={conversations}
              loading={historyLoading}
              onSelect={selectConversation}
              onNew={startNewConversation}
            />
          ) : (
            <>
              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-4">
                {loading && (
                  <div className="flex justify-center items-center h-full">
                    <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                  </div>
                )}
                {!loading && messages.length === 0 && (
                  <div className="flex flex-col items-center justify-center h-full text-center gap-3 px-4">
                    <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
                      <MessageSquare className="w-6 h-6 text-primary" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">How can I help?</p>
                      <p className="text-xs text-muted-foreground mt-1">Ask about quotes, jobs, customers, scheduling, commissions, or anything about the business.</p>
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
                {!loading && messages.map((msg, idx) => (
                  <MessageBubble key={idx} message={msg} />
                ))}
                <div ref={messagesEndRef} />
              </div>

              {/* Input */}
              <div className="border-t p-3 shrink-0">
                <div className="flex items-end gap-2">
                  <textarea
                    ref={inputRef}
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Ask anything..."
                    rows={1}
                    disabled={isStreaming || loading}
                    className="flex-1 resize-none text-sm border border-input rounded-xl px-3 py-2 focus:outline-none focus:ring-1 focus:ring-ring bg-background max-h-24 disabled:opacity-50"
                    style={{ lineHeight: '1.4' }}
                  />
                  <button
                    onClick={handleSend}
                    disabled={!input.trim() || isStreaming || loading}
                    className="w-8 h-8 bg-primary text-primary-foreground rounded-xl flex items-center justify-center hover:bg-primary/90 disabled:opacity-40 transition-all shrink-0"
                  >
                    {isStreaming
                      ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      : <Send className="w-3.5 h-3.5" />
                    }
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