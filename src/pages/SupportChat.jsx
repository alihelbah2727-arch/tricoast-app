import React, { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Send, Headphones, Loader2, AlertCircle, CheckCircle2, MessageSquare, Bug, FileText, Calendar, DollarSign, HelpCircle } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import MessageBubble from '@/components/agent/MessageBubble';
import TicketList from '@/components/support/TicketList';

const BUG_KEYWORDS = ['bug', 'broken', 'error', 'crash', 'not working', 'issue', 'problem', 'glitch', 'fails', 'failed', 'fix'];

function isBugReport(text) {
  const lower = text.toLowerCase();
  return BUG_KEYWORDS.some(kw => lower.includes(kw));
}

const SUGGESTIONS = [
  { label: 'Report a Bug', icon: Bug, text: 'I found a bug: ', category: 'bug' },
  { label: 'Quote Help', icon: FileText, text: 'I need help with a quote: ', category: 'sales' },
  { label: 'Scheduling Issue', icon: Calendar, text: 'I have a scheduling question: ', category: 'operations' },
  { label: 'Commission Question', icon: DollarSign, text: 'I have a question about commissions: ', category: 'finance' },
  { label: 'General Question', icon: HelpCircle, text: 'I have a general question: ', category: 'general' },
];

export default function SupportChat() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [conversation, setConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [directDialogOpen, setDirectDialogOpen] = useState(false);
  const [directMessage, setDirectMessage] = useState('');
  const [directCategory, setDirectCategory] = useState('general');
  const [directSending, setDirectSending] = useState(false);
  const [directSent, setDirectSent] = useState(false);
  const [activeTab, setActiveTab] = useState('chat');
  const bottomRef = useRef(null);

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

  useEffect(() => {
    if (!conversation?.id) return;
    const unsub = base44.agents.subscribeToConversation(conversation.id, (data) => {
      setMessages(data.messages || []);
    });
    return unsub;
  }, [conversation?.id]);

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

      // Auto-notify admins if it looks like a bug report
      if (isBugReport(text)) {
        base44.functions.invoke('notifySupportRequest', {
          message: text,
          user_name: user?.full_name,
          user_email: user?.email,
          type: 'bug',
        }).catch(() => {});
      }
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

  const handleDirectSend = async () => {
    if (!directMessage.trim()) return;
    setDirectSending(true);
    try {
      const response = await base44.functions.invoke('notifySupportRequest', {
        message: directMessage.trim(),
        user_name: user?.full_name,
        user_email: user?.email,
        type: 'direct',
        category: directCategory,
      });
      console.log('Support ticket response:', response);
      setDirectSent(true);
      setDirectMessage('');
      toast({ title: '✅ Support ticket created', description: 'An admin will follow up with you shortly.' });
    } catch (error) {
      console.error('Support ticket error:', error);
      const errorMsg = error?.response?.data?.error || error?.message || 'Unknown error';
      toast({ 
        title: 'Failed to send', 
        description: `Error: ${errorMsg}. Please try again or contact an admin directly.`, 
        variant: 'destructive' 
      });
    } finally {
      setDirectSending(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-primary/10">
            <Headphones className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">App Support</h1>
            <p className="text-sm text-muted-foreground">Get help with issues, bugs, and general questions</p>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="gap-2 border-orange-300 text-orange-700 hover:bg-orange-50"
          onClick={() => { setDirectDialogOpen(true); setDirectSent(false); setActiveTab('tickets'); }}
        >
          <AlertCircle className="w-4 h-4" />
          Create Support Ticket
        </Button>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="chat" className="gap-2">
            <MessageSquare className="w-4 h-4" />
            Chat
          </TabsTrigger>
          <TabsTrigger value="tickets" className="gap-2">
            <AlertCircle className="w-4 h-4" />
            My Tickets
          </TabsTrigger>
        </TabsList>

        <TabsContent value="chat" className="mt-4">
          <Card className="flex flex-col h-[70vh]">
            {/* Context-Aware Suggestions */}
            <div className="border-b p-4 bg-muted/30">
              <p className="text-xs font-medium text-muted-foreground mb-2">Quick suggestions:</p>
              <div className="flex flex-wrap gap-2">
                {SUGGESTIONS.map((suggestion) => {
                  const Icon = suggestion.icon;
                  return (
                    <Button
                      key={suggestion.label}
                      variant="outline"
                      size="sm"
                      className="gap-1.5 text-xs h-8 hover:bg-primary/5"
                      onClick={() => {
                        setInput(suggestion.text);
                        setDirectCategory(suggestion.category);
                      }}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {suggestion.label}
                    </Button>
                  );
                })}
              </div>
            </div>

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
                <p className="text-sm text-muted-foreground mt-1">
                  Describe your issue or question. If you mention a bug, admins will be notified automatically.
                </p>
              </div>
            </div>
          ) : (
            messages
              .filter(m => m.role === 'user' || m.role === 'assistant')
              .map((msg, i) => <MessageBubble key={i} message={msg} />)
          )}
          <div ref={bottomRef} />
        </div>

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
        </TabsContent>

        <TabsContent value="tickets" className="mt-4">
          <TicketList userEmail={user?.email} />
        </TabsContent>
      </Tabs>

      {/* Direct to Admin Dialog */}
      <Dialog open={directDialogOpen} onOpenChange={setDirectDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-orange-500" />
              Send Direct Request to Admin
            </DialogTitle>
          </DialogHeader>
          {directSent ? (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <CheckCircle2 className="w-10 h-10 text-green-500" />
              <p className="font-semibold">Message sent to admin(s)</p>
              <p className="text-sm text-muted-foreground">An admin will follow up with you shortly.</p>
              <Button variant="outline" onClick={() => setDirectDialogOpen(false)}>Close</Button>
            </div>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                Describe your issue and it will be sent directly to all admins by email.
              </p>
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1 block">Category</label>
                <Select value={directCategory} onValueChange={setDirectCategory}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="general">General Support</SelectItem>
                    <SelectItem value="bug">Bug Report</SelectItem>
                    <SelectItem value="sales">Quote & Sales</SelectItem>
                    <SelectItem value="operations">Operations & Scheduling</SelectItem>
                    <SelectItem value="finance">Finance & Commission</SelectItem>
                    <SelectItem value="hr">Onboarding & HR</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Textarea
                placeholder="Describe your issue or request..."
                value={directMessage}
                onChange={e => setDirectMessage(e.target.value)}
                rows={5}
                className="resize-none"
              />
              <DialogFooter>
                <Button variant="outline" onClick={() => setDirectDialogOpen(false)}>Cancel</Button>
                <Button
                  onClick={handleDirectSend}
                  disabled={!directMessage.trim() || directSending}
                  className="gap-2"
                >
                  {directSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  Create Support Ticket
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}