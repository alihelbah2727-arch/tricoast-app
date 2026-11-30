import React, { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Send, Headphones, Loader2, AlertCircle, CheckCircle2, MessageSquare, Bug, FileText, Calendar, DollarSign, HelpCircle, Paperclip, X, RotateCcw } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import MessageBubble from '@/components/agent/MessageBubble';
import TicketList from '@/components/support/TicketList';
import ConfirmDeleteDialog from '@/components/ui/ConfirmDeleteDialog';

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
  // A chat popup deep-links with ?chat=<ticketId> — land on My Tickets so the
  // thread it names is mounted and can open itself.
  const [activeTab, setActiveTab] = useState(() =>
    new URLSearchParams(window.location.search).get('chat') ? 'tickets' : 'chat'
  );
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [directFile, setDirectFile] = useState(null);
  const [directUploading, setDirectUploading] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const bottomRef = useRef(null);
  const fileInputRef = useRef(null);
  const directFileInputRef = useRef(null);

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
    if ((!input.trim() && !selectedFile) || !conversation || sending) return;
    
    const text = input.trim();
    setInput('');
    setSending(true);
    
    try {
      let fileUrls = null;
      
      // Upload file if selected
      if (selectedFile) {
        setUploading(true);
        const formData = new FormData();
        formData.append('file', selectedFile);
        
        const uploadResponse = await base44.integrations.Core.UploadFile({ file: selectedFile });
        fileUrls = [uploadResponse.file_url];
        setUploading(false);
        setSelectedFile(null);
      }
      
      await base44.agents.addMessage(conversation, { 
        role: 'user', 
        content: text,
        file_urls: fileUrls
      });

      // Auto-notify admins if it looks like a bug report
      if (isBugReport(text)) {
        base44.functions.invoke('notifySupportRequest', {
          message: text,
          user_name: user?.full_name,
          user_email: user?.email,
          type: 'bug',
          conversation_id: conversation?.id,
        }).catch(() => {});
      }
    } catch (error) {
      console.error('File upload error:', error);
      toast({
        title: 'Upload failed',
        description: 'Failed to upload file. Please try again.',
        variant: 'destructive'
      });
      setUploading(false);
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

  const handleFileSelect = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
    }
  };

  const handleRemoveFile = () => {
    setSelectedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleDirectSend = async () => {
    if (!directMessage.trim()) return;
    setDirectSending(true);
    try {
      let fileUrls = null;
      
      // Upload file if selected
      if (directFile) {
        setDirectUploading(true);
        const uploadResponse = await base44.integrations.Core.UploadFile({ file: directFile });
        fileUrls = [uploadResponse.file_url];
        setDirectUploading(false);
      }
      
      await base44.functions.invoke('notifySupportRequest', {
        message: directMessage.trim(),
        user_name: user?.full_name,
        user_email: user?.email,
        type: 'direct',
        category: directCategory,
        file_urls: fileUrls,
        conversation_id: conversation?.id,
      });
      setDirectSent(true);
      setDirectMessage('');
      setDirectFile(null);
      if (directFileInputRef.current) {
        directFileInputRef.current.value = '';
      }
      toast({ title: '✅ Support ticket created', description: 'An admin will follow up with you shortly.' });
    } catch (error) {
      console.error('Support ticket error:', error);
      toast({ 
        title: 'Failed to send', 
        description: 'Could not submit ticket. Please try again.', 
        variant: 'destructive' 
      });
      setDirectUploading(false);
    } finally {
      setDirectSending(false);
    }
  };

  const handleDirectFileSelect = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setDirectFile(file);
    }
  };

  const handleRemoveDirectFile = () => {
    setDirectFile(null);
    if (directFileInputRef.current) {
      directFileInputRef.current.value = '';
    }
  };

  const handleClearChat = async () => {
    if (!conversation || clearing) return;
    setClearing(true);
    try {
      const fresh = await base44.agents.createConversation({
        agent_name: 'support_agent',
        metadata: { name: 'Support Chat' },
      });
      setConversation(fresh);
      setMessages(fresh.messages || []);
      toast({ title: 'Chat cleared', description: 'Started a fresh support conversation.' });
    } catch (error) {
      console.error('Clear chat error:', error);
      toast({ title: 'Could not clear chat', description: 'Please try again.', variant: 'destructive' });
    } finally {
      setClearing(false);
      setConfirmClear(false);
    }
  };

  return (
    <div className="w-full space-y-4">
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
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-muted-foreground">Quick suggestions:</p>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1.5 text-xs text-muted-foreground hover:text-destructive"
                  disabled={clearing || messages.length === 0 || sending || uploading}
                  onClick={() => setConfirmClear(true)}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Clear Chat
                </Button>
              </div>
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

        <div className="border-t p-3 space-y-2">
          {/* File Preview */}
          {selectedFile && (
            <div className="flex items-center gap-2 p-2 bg-muted rounded-lg">
              <FileText className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm text-muted-foreground flex-1 truncate">{selectedFile.name}</span>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                onClick={handleRemoveFile}
                disabled={uploading}
              >
                <X className="w-3 h-3" />
              </Button>
            </div>
          )}
          
          <div className="flex gap-2 items-end">
            <input
              ref={fileInputRef}
              type="file"
              onChange={handleFileSelect}
              className="hidden"
              accept=".pdf,.doc,.docx,.txt,.png,.jpg,.jpeg,.gif,.csv,.xlsx"
            />
            <Button
              variant="outline"
              size="icon"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading || sending}
              className="shrink-0"
            >
              <Paperclip className="w-4 h-4" />
            </Button>
            <Textarea
              placeholder="Describe your issue... (Enter to send, Shift+Enter for new line)"
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              className="resize-none min-h-[44px] max-h-32 flex-1"
              rows={1}
              disabled={uploading}
            />
            <Button 
              onClick={handleSend} 
              disabled={(!input.trim() && !selectedFile) || sending || uploading} 
              size="icon" 
              className="shrink-0"
            >
              {sending || uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </Button>
          </div>
        </div>
          </Card>
        </TabsContent>

        <TabsContent value="tickets" className="mt-4">
          <TicketList userEmail={user?.email} userName={user?.full_name} />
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
                    <SelectItem value="new_line_item_suggestion">New Line Item Suggestion</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {/* File Attachment */}
              {directFile && (
                <div className="flex items-center gap-2 p-2 bg-muted rounded-lg">
                  <FileText className="w-4 h-4 text-muted-foreground" />
                  <span className="text-sm text-muted-foreground flex-1 truncate">{directFile.name}</span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6"
                    onClick={handleRemoveDirectFile}
                    disabled={directUploading}
                  >
                    <X className="w-3 h-3" />
                  </Button>
                </div>
              )}
              <div className="flex gap-2 items-center">
                <input
                  ref={directFileInputRef}
                  type="file"
                  onChange={handleDirectFileSelect}
                  className="hidden"
                  accept=".pdf,.doc,.docx,.txt,.png,.jpg,.jpeg,.gif,.csv,.xlsx"
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => directFileInputRef.current?.click()}
                  disabled={directUploading || directSending}
                  className="gap-1"
                >
                  <Paperclip className="w-4 h-4" />
                  Attach File
                </Button>
              </div>
              <Textarea
                placeholder="Describe your issue or request..."
                value={directMessage}
                onChange={e => setDirectMessage(e.target.value)}
                rows={5}
                className="resize-none"
                disabled={directUploading}
              />
              <DialogFooter>
                <Button variant="outline" onClick={() => setDirectDialogOpen(false)}>Cancel</Button>
                <Button
                  onClick={handleDirectSend}
                  disabled={(!directMessage.trim() && !directFile) || directSending || directUploading}
                  className="gap-2"
                >
                  {directSending || directUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  Create Support Ticket
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDeleteDialog
        open={confirmClear}
        title="Clear this chat?"
        description="This starts a fresh support conversation. Your previous messages here will no longer be shown. This action cannot be undone."
        onConfirm={handleClearChat}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
}