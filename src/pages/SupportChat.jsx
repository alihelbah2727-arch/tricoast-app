import React, { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Send, Headphones, Loader2 } from 'lucide-react';
import MessageBubble from '@/components/agent/MessageBubble';

export default function SupportChat() {
  const { user } = useAuth();
  const [conversation, setConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const bottomRef = useRef(null);

  // Create or load conversation on mount
  useEffect(() => {
    async function init() {
      try {
        const convs = await base44.agents.listConversations({ agent_name: 'support_agent' });
        let conv = convs?.[0];
        if (!conv) {
          conv = await base44.agents.createConversation({
            agent_name: 'support_agent',
            metadata: { name: 'Support Chat' },
          });
        }
        setConversation(conv);
        setMessages(conv.messages || []);
      } finally {
        setLoading(false);
      }
    }
    init();
  }, []);

  // Subscribe to real-time updates
  useEffect(() => {
    if (!conversation?.id) return;
    const unsub = base44.agents.subscribeToConversation(conversation.id, (data) => {
      setMessages(data.messages || []);
    });
    return unsub;
  }, [conversation?.id]);

  // Scroll to bottom on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async () => {
    if (!input.trim() || !conversation || sending) return;
    const text = input.trim();
    setInput('');
    setSending(true);
    try {
      await base44.agents.addMessage(conversation, { role: 'user', content: text });
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <div className="flex items-center gap-3">
        <div className="p-2.5 rounded-xl bg-primary/10">
          <Headphones className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">App Support</h1>
          <p className="text-sm text-muted-foreground">Chat with our support agent for help and bug reports</p>
        </div>
      </div>

      <Card className="flex flex-col h-[70vh]">
        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {loading ? (
            <div className="flex justify-center items-center h-full">
              <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
            </div>
          ) : messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center gap-3">
              <div className="p-4 rounded-full bg-primary/10">
                <Headphones className="w-8 h-8 text-primary" />
              </div>
              <div>
                <p className="font-semibold">How can we help?</p>
                <p className="text-sm text-muted-foreground mt-1">Describe your issue or question and our support agent will assist you.</p>
              </div>
            </div>
          ) : (
            messages
              .filter(m => m.role === 'user' || m.role === 'assistant')
              .map((msg, i) => <MessageBubble key={i} message={msg} />)
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input */}
        <div className="border-t p-3 flex gap-2 items-end">
          <Textarea
            placeholder="Describe your issue... (Enter to send, Shift+Enter for new line)"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            className="resize-none min-h-[44px] max-h-32"
            rows={1}
          />
          <Button onClick={handleSend} disabled={!input.trim() || sending} size="icon" className="shrink-0">
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </Button>
        </div>
      </Card>
    </div>
  );
}