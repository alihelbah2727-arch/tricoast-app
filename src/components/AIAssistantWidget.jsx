import React, { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { Bot, X, Send, Minimize2, MessageSquare, Loader2 } from 'lucide-react';
import ReactMarkdown from 'react-markdown';

const AGENT_NAME = 'tricoast_assistant';

function MessageBubble({ message }) {
  const isUser = message.role === 'user';
  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'} mb-3`}>
      {!isUser && (
        <div className="w-6 h-6 rounded-full bg-primary flex items-center justify-center mr-2 mt-0.5 shrink-0">
          <Bot className="w-3.5 h-3.5 text-white" />
        </div>
      )}
      <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${
        isUser
          ? 'bg-primary text-primary-foreground rounded-tr-sm'
          : 'bg-muted text-foreground rounded-tl-sm'
      }`}>
        {isUser
          ? <p className="whitespace-pre-wrap">{message.content}</p>
          : <ReactMarkdown className="prose prose-sm max-w-none text-sm [&_p]:mb-1 [&_ul]:mt-1 [&_li]:text-sm">{message.content || '...'}</ReactMarkdown>
        }
        {message.tool_calls?.some(tc => ['pending', 'running', 'in_progress'].includes(tc.status)) && (
          <div className="flex items-center gap-1.5 mt-1.5 text-xs text-muted-foreground">
            <Loader2 className="w-3 h-3 animate-spin" />
            Looking up data...
          </div>
        )}
      </div>
    </div>
  );
}

export default function AIAssistantWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [conversation, setConversation] = useState(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => { scrollToBottom(); }, [messages]);

  useEffect(() => {
    if (open && !conversation) {
      initConversation();
    }
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [open]);

  useEffect(() => {
    if (!conversation?.id) return;
    const unsubscribe = base44.agents.subscribeToConversation(conversation.id, (data) => {
      setMessages(data.messages || []);
      const hasActiveCall = data.messages?.some(m =>
        m.tool_calls?.some(tc => ['pending', 'running', 'in_progress'].includes(tc.status))
      );
      if (!hasActiveCall) setSending(false);
    });
    return () => unsubscribe();
  }, [conversation?.id]);

  const initConversation = async () => {
    setLoading(true);
    try {
      const conv = await base44.agents.createConversation({
        agent_name: AGENT_NAME,
        metadata: { name: 'Tri Coast Assistant' },
      });
      setConversation(conv);
      setMessages(conv.messages || []);
    } catch (e) {
      console.error('Failed to start conversation:', e);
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

  const isStreaming = messages.some(m =>
    m.tool_calls?.some(tc => ['pending', 'running', 'in_progress'].includes(tc.status))
  );

  return (
    <>
      {/* Floating button */}
      <button
        onClick={() => setOpen(v => !v)}
        className="print-hide fixed bottom-6 right-6 z-50 w-13 h-13 w-[52px] h-[52px] bg-primary text-primary-foreground rounded-full shadow-lg hover:bg-primary/90 transition-all flex items-center justify-center"
        title="AI Assistant"
      >
        {open ? <X className="w-5 h-5" /> : <Bot className="w-5 h-5" />}
      </button>

      {/* Chat window */}
      {open && (
        <div className="print-hide fixed bottom-20 right-6 z-50 w-[360px] h-[520px] bg-white rounded-2xl shadow-2xl border border-border flex flex-col overflow-hidden">
          {/* Header */}
          <div className="bg-secondary text-secondary-foreground px-4 py-3 flex items-center gap-2.5 shrink-0">
            <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center">
              <Bot className="w-4 h-4 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold">Tri Coast Assistant</p>
              <p className="text-xs text-secondary-foreground/60">AI-powered · Always available</p>
            </div>
            <button onClick={() => setOpen(false)} className="text-secondary-foreground/50 hover:text-secondary-foreground transition-colors">
              <Minimize2 className="w-4 h-4" />
            </button>
          </div>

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
                  <p className="text-xs text-muted-foreground mt-1">Ask me about quotes, jobs, customers, scheduling, commissions, or anything about the business.</p>
                </div>
                <div className="flex flex-col gap-1.5 w-full mt-1">
                  {["Show me today's sold quotes", "Which leads need follow-up?", "Summarize pending approvals"].map(suggestion => (
                    <button
                      key={suggestion}
                      onClick={() => { setInput(suggestion); inputRef.current?.focus(); }}
                      className="text-xs text-left px-3 py-2 bg-muted hover:bg-muted/80 rounded-lg text-muted-foreground hover:text-foreground transition-colors"
                    >
                      {suggestion}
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
                disabled={sending || loading}
                className="flex-1 resize-none text-sm border border-input rounded-xl px-3 py-2 focus:outline-none focus:ring-1 focus:ring-ring bg-background max-h-24 disabled:opacity-50"
                style={{ lineHeight: '1.4' }}
              />
              <button
                onClick={handleSend}
                disabled={!input.trim() || sending || loading}
                className="w-8 h-8 bg-primary text-primary-foreground rounded-xl flex items-center justify-center hover:bg-primary/90 disabled:opacity-40 transition-all shrink-0"
              >
                {sending || isStreaming
                  ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  : <Send className="w-3.5 h-3.5" />
                }
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}