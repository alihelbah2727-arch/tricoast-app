import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/components/ui/use-toast';
import { Headphones, Bug, AlertCircle, CheckCircle2, Clock, Loader2, User, Send, MessageSquare, MessagesSquare, ChevronDown, ChevronUp, Paperclip, X, Image } from 'lucide-react';
import { formatDistanceToNow, format } from 'date-fns';
import ReactMarkdown from 'react-markdown';
import { useAllUsers } from '@/lib/useAllUsers';
import TicketChatDialog from '@/components/support/TicketChatDialog';

const STATUS_CONFIG = {
  open: { label: 'Open', color: 'bg-red-100 text-red-700', icon: AlertCircle },
  in_progress: { label: 'In Progress', color: 'bg-amber-100 text-amber-700', icon: Clock },
  resolved: { label: 'Resolved', color: 'bg-green-100 text-green-700', icon: CheckCircle2 },
};

// How a ticket reached us: bug reports are raised automatically by the AI support
// chat, everything else was submitted through "Create Support Ticket".
const SOURCE_CONFIG = {
  ai: { label: 'AI Chat', color: 'bg-indigo-100 text-indigo-700', icon: MessageSquare },
  direct: { label: 'Create Support Ticket', color: 'bg-slate-100 text-slate-700', icon: Send },
};

const getSource = (ticket) => (ticket?.type === 'bug' ? 'ai' : 'direct');

// Some tickets are written straight to the entity by the AI support assistant,
// which stores no reporter details. Fall back to the account that created the
// ticket so those tickets name a real person instead of "Unknown User".
const resolveReporter = (ticket, users = []) => {
  const name = (ticket?.reporter_name || '').trim();
  const email = (ticket?.reporter_email || '').trim();
  if (name && email) return { name, email };
  const creator = users.find(u => u.id === ticket?.created_by_id) || null;
  return {
    name: name || creator?.full_name || creator?.email || 'Unknown User',
    email: email || creator?.email || '',
  };
};

// Full date & timestamp, e.g. "Nov 23, 2026 at 11:58 AM"
const formatTimestamp = (value) => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return `${format(d, 'MMM d, yyyy')} at ${format(d, 'h:mm a')}`;
};

export default function SupportTickets() {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [adminNotes, setAdminNotes] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterSource, setFilterSource] = useState('all');
  const [replyMessage, setReplyMessage] = useState('');
  const [replyCc, setReplyCc] = useState('');
  const [replyAttachments, setReplyAttachments] = useState([]); // [{name, url, type}]
  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false);
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [chatTicket, setChatTicket] = useState(null);
  const [convoMessages, setConvoMessages] = useState([]);
  const [convoLoading, setConvoLoading] = useState(false);
  const [showConvo, setShowConvo] = useState(false);
  const [searchParams] = useSearchParams();
  const deepLinkTicketId = searchParams.get('ticket');
  const [deepLinkHandled, setDeepLinkHandled] = useState(false);
  const deepLinkChatId = searchParams.get('chat');
  const [chatLinkHandled, setChatLinkHandled] = useState(false);

  const { data: tickets = [], isLoading } = useQuery({
    queryKey: ['support-tickets'],
    queryFn: () => base44.entities.SupportTicket.list('-created_date', 200),
  });

  // Used to name the reporter on tickets that carry no reporter details.
  const { data: allUsers = [] } = useAllUsers();

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => base44.entities.SupportTicket.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
      setSelectedTicket(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.SupportTicket.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
      setShowDeleteConfirm(false);
      setSelectedTicket(null);
    },
  });

  const handleDelete = () => {
    deleteMutation.mutate(selectedTicket.id);
  };

  // A status change always emails the reporter. The notification is awaited right
  // after the change is saved, so a mail problem is reported without undoing it.
  const handleStatusChange = async (ticket, newStatus) => {
    const previousStatus = ticket.status;
    if (!newStatus || previousStatus === newStatus) return;

    const updates = { status: newStatus };
    if (newStatus === 'resolved') {
      updates.resolved_by = user?.email;
      updates.resolved_at = new Date().toISOString();
      // The admin notes are the resolution explanation the reporter receives,
      // so they are saved with the status change before the email goes out.
      updates.admin_notes = adminNotes;
    }

    try {
      await updateMutation.mutateAsync({ id: ticket.id, data: updates });
    } catch (e) {
      toast({
        variant: 'destructive',
        title: 'Status not saved',
        description: e?.message || 'The ticket status could not be saved.',
      });
      return;
    }

    try {
      const res = await base44.functions.invoke('notifySupportTicketStatus', {
        ticket_id: ticket.id,
        previous_status: previousStatus,
        new_status: newStatus,
      });
      const payload = res?.data || res || {};
      if (payload?.skipped === 'no_reporter_email') {
        toast({
          variant: 'destructive',
          title: 'Status saved — reporter not emailed',
          description: 'This ticket has no reporter email on file.',
        });
      }
    } catch (e) {
      toast({
        variant: 'destructive',
        title: 'Status saved — reporter not emailed',
        description: e?.response?.data?.error || e?.message || 'The status notification email could not be sent.',
      });
    }
  };

  const handleSaveNotes = () => {
    updateMutation.mutate({
      id: selectedTicket.id,
      data: { admin_notes: adminNotes },
    });
  };

  const openTicket = (ticket) => {
    setSelectedTicket(ticket);
    setAdminNotes(ticket.admin_notes || '');
    setReplyMessage('');
    setReplyCc('');
    setReplyAttachments([]);
    setShowConvo(false);
    setConvoMessages([]);
  };

  // Opened from the "View Support Ticket" button in the notification email
  // (/support-tickets?ticket=<id>) — open that ticket straight away.
  useEffect(() => {
    if (deepLinkHandled || !deepLinkTicketId || isLoading) return;
    setDeepLinkHandled(true);
    const match = tickets.find(t => t.id === deepLinkTicketId);
    if (match) {
      openTicket(match);
    } else {
      base44.entities.SupportTicket.get(deepLinkTicketId)
        .then(ticket => ticket && openTicket(ticket))
        .catch(() => {});
    }
  }, [deepLinkTicketId, deepLinkHandled, isLoading, tickets]);

  // Arriving from a chat popup: open that ticket's chat thread straight away.
  useEffect(() => {
    if (chatLinkHandled || !deepLinkChatId || isLoading) return;
    setChatLinkHandled(true);
    const match = tickets.find(t => t.id === deepLinkChatId);
    if (match) {
      setChatTicket(match);
    } else {
      base44.entities.SupportTicket.get(deepLinkChatId)
        .then(ticket => ticket && setChatTicket(ticket))
        .catch(() => {});
    }
  }, [deepLinkChatId, chatLinkHandled, isLoading, tickets]);

  const handleAttachmentUpload = async (files) => {
    if (!files || files.length === 0) return;
    setIsUploadingAttachment(true);
    try {
      for (const file of Array.from(files)) {
        const { file_url } = await base44.integrations.Core.UploadFile({ file });
        setReplyAttachments(prev => [...prev, { name: file.name, url: file_url, type: file.type }]);
      }
    } catch {
      // silent
    } finally {
      setIsUploadingAttachment(false);
    }
  };

  const handleReplyPaste = async (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const imageItems = Array.from(items).filter(item => item.type.startsWith('image/'));
    if (imageItems.length === 0) return;
    e.preventDefault();
    setIsUploadingAttachment(true);
    try {
      for (const item of imageItems) {
        const file = item.getAsFile();
        if (!file) continue;
        const { file_url } = await base44.integrations.Core.UploadFile({ file });
        setReplyAttachments(prev => [...prev, { name: `pasted-image-${Date.now()}.png`, url: file_url, type: file.type }]);
      }
    } catch {
      // silent
    } finally {
      setIsUploadingAttachment(false);
    }
  };

  const loadConversation = async () => {
    if (!selectedTicket?.conversation_id) return;
    setConvoLoading(true);
    try {
      const convo = await base44.agents.getConversation(selectedTicket.conversation_id);
      setConvoMessages((convo?.messages || []).filter(m => m.role === 'user' || m.role === 'assistant'));
      setShowConvo(true);
    } catch (err) {
      console.error('Failed to load conversation', err);
    } finally {
      setConvoLoading(false);
    }
  };

  const handleSendReply = async () => {
    if (!replyMessage.trim() && replyAttachments.length === 0) return;
    setIsSendingReply(true);
    try {
      const reporter = resolveReporter(selectedTicket, allUsers);
      const res = await base44.functions.invoke('replySupportTicket', {
        ticket_id: selectedTicket.id,
        reply_message: replyMessage,
        reporter_email: reporter.email,
        reporter_name: reporter.name,
        attachments: replyAttachments,
        cc_emails: replyCc.split(',').map(e => e.trim()).filter(Boolean),
      });
      // The reply is always saved; only some addresses may not have received it.
      const payload = res?.data || res || {};
      if (payload?.failed?.length > 0) {
        toast({
          variant: 'destructive',
          title: 'Reply saved — some emails not sent',
          description: `Could not email: ${payload.failed.map(f => f.email).join(', ')}`,
        });
      }
      setReplyMessage('');
      setReplyCc('');
      setReplyAttachments([]);
      queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
      // The reply is now in the ticket's chat thread — open it so the conversation continues.
      setChatTicket(selectedTicket);
    } finally {
      setIsSendingReply(false);
    }
  };

const CATEGORY_CONFIG = {
  bug: { label: 'Bug Report', color: 'bg-red-100 text-red-700' },
  operations: { label: 'Operations', color: 'bg-blue-100 text-blue-700' },
  sales: { label: 'Quote & Sales', color: 'bg-purple-100 text-purple-700' },
  finance: { label: 'Finance', color: 'bg-emerald-100 text-emerald-700' },
  hr: { label: 'HR & Onboarding', color: 'bg-teal-100 text-teal-700' },
  general: { label: 'General', color: 'bg-slate-100 text-slate-700' },
};

  const filtered = tickets.filter(t => {
    const matchStatus = filterStatus === 'all' || t.status === filterStatus;
    const matchCategory = filterCategory === 'all' || t.category === filterCategory;
    const matchSource = filterSource === 'all' || getSource(t) === filterSource;
    return matchStatus && matchCategory && matchSource;
  });

  const counts = {
    open: tickets.filter(t => t.status === 'open').length,
    in_progress: tickets.filter(t => t.status === 'in_progress').length,
    resolved: tickets.filter(t => t.status === 'resolved').length,
  };

  const selectedReporter = selectedTicket
    ? resolveReporter(selectedTicket, allUsers)
    : { name: '', email: '' };

  const sourceCounts = {
    all: tickets.length,
    ai: tickets.filter(t => getSource(t) === 'ai').length,
    direct: tickets.filter(t => getSource(t) === 'direct').length,
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-primary/10">
            <Headphones className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Support Tickets</h1>
            <p className="text-sm text-muted-foreground">All user-submitted support requests and bug reports</p>
          </div>
        </div>
        <div className="flex gap-2">
          <Select value={filterSource} onValueChange={setFilterSource}>
            <SelectTrigger className="w-56">
              <SelectValue placeholder="Filter by source" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Sources ({sourceCounts.all})</SelectItem>
              <SelectItem value="ai">AI Chat ({sourceCounts.ai})</SelectItem>
              <SelectItem value="direct">Create Support Ticket ({sourceCounts.direct})</SelectItem>
            </SelectContent>
          </Select>
          <Select value={filterCategory} onValueChange={setFilterCategory}>
            <SelectTrigger className="w-44">
              <SelectValue placeholder="Filter by category" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Categories</SelectItem>
              <SelectItem value="bug">Bug Report</SelectItem>
              <SelectItem value="sales">Quote & Sales</SelectItem>
              <SelectItem value="operations">Operations</SelectItem>
              <SelectItem value="finance">Finance</SelectItem>
              <SelectItem value="hr">HR & Onboarding</SelectItem>
              <SelectItem value="general">General</SelectItem>
            </SelectContent>
          </Select>
          <Select value={filterStatus} onValueChange={setFilterStatus}>
            <SelectTrigger className="w-40">
              <SelectValue placeholder="Filter by status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Tickets</SelectItem>
              <SelectItem value="open">Open</SelectItem>
              <SelectItem value="in_progress">In Progress</SelectItem>
              <SelectItem value="resolved">Resolved</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[
          { key: 'open', label: 'Open', color: 'text-red-600', bg: 'bg-red-50' },
          { key: 'in_progress', label: 'In Progress', color: 'text-amber-600', bg: 'bg-amber-50' },
          { key: 'resolved', label: 'Resolved', color: 'text-green-600', bg: 'bg-green-50' },
        ].map(({ key, label, color, bg }) => (
          <Card key={key} className={`${bg} border-0 cursor-pointer`} onClick={() => setFilterStatus(key)}>
            <CardContent className="p-4 text-center">
              <div className={`text-3xl font-bold ${color}`}>{counts[key]}</div>
              <div className="text-sm text-muted-foreground mt-1">{label}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Tickets List */}
      {isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <Headphones className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p>No tickets found.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(ticket => {
            const status = STATUS_CONFIG[ticket.status] || STATUS_CONFIG.open;
            const StatusIcon = status.icon;
            const source = SOURCE_CONFIG[getSource(ticket)];
            const SourceIcon = source.icon;
            const reporter = resolveReporter(ticket, allUsers);
            return (
              <Card
                key={ticket.id}
                className="cursor-pointer hover:shadow-md transition-shadow"
                onClick={() => openTicket(ticket)}
              >
                <CardContent className="p-4 flex items-start gap-4">
                  <div className="mt-0.5">
                    {ticket.type === 'bug'
                      ? <Bug className="w-5 h-5 text-red-500" />
                      : <AlertCircle className="w-5 h-5 text-orange-500" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm">{reporter.name}</span>
                      <span className="text-xs text-muted-foreground">{reporter.email}</span>
                      <Badge className={`${source.color} text-xs gap-1 inline-flex items-center`}>
                        <SourceIcon className="w-3 h-3" />
                        {source.label}
                      </Badge>
                      {ticket.category && CATEGORY_CONFIG[ticket.category] && (
                        <Badge className={`${CATEGORY_CONFIG[ticket.category].color} text-xs`}>
                          {CATEGORY_CONFIG[ticket.category].label}
                        </Badge>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{ticket.message}</p>
                    <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1.5">
                      <Clock className="w-3 h-3" />
                      <span className="font-medium text-foreground/80">{formatTimestamp(ticket.created_date)}</span>
                      {ticket.created_date && (
                        <span className="text-muted-foreground">
                          ({formatDistanceToNow(new Date(ticket.created_date), { addSuffix: true })})
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <StatusIcon className="w-3.5 h-3.5" />
                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${status.color}`}>{status.label}</span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Ticket Detail Dialog */}
      {selectedTicket && (
        <>
        <Dialog open={!!selectedTicket} onOpenChange={() => setSelectedTicket(null)}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                {selectedTicket.type === 'bug'
                  ? <Bug className="w-5 h-5 text-red-500" />
                  : <AlertCircle className="w-5 h-5 text-orange-500" />}
                {selectedTicket.type === 'bug' ? 'Bug Report' : 'Support Request'}
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-4">
              <div className="flex items-center gap-2 text-sm flex-wrap">
                <User className="w-4 h-4 text-muted-foreground" />
                <span className="font-medium">{selectedReporter.name}</span>
                <span className="text-muted-foreground">{selectedReporter.email}</span>
                <Badge className={`${SOURCE_CONFIG[getSource(selectedTicket)].color} text-xs`}>
                  {SOURCE_CONFIG[getSource(selectedTicket)].label}
                </Badge>
                {selectedTicket.category && CATEGORY_CONFIG[selectedTicket.category] && (
                  <Badge className={`${CATEGORY_CONFIG[selectedTicket.category].color} text-xs`}>
                    {CATEGORY_CONFIG[selectedTicket.category].label}
                  </Badge>
                )}
              </div>

              <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
                <Clock className="w-3.5 h-3.5" />
                <span>Submitted <span className="font-medium text-foreground/80">{formatTimestamp(selectedTicket.created_date)}</span></span>
              </div>

              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Issue</p>
                <p className="text-sm bg-muted rounded-lg p-3 whitespace-pre-wrap">{selectedTicket.message}</p>
              </div>

              {/* Screenshots the reporter attached when submitting the ticket */}
              {selectedTicket.attachments?.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">
                    Screenshots & Attachments ({selectedTicket.attachments.length})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {selectedTicket.attachments.map((att, idx) => {
                      const isImg = String(att.type || '').startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp)$/i.test(att.name || att.url || '');
                      return (
                        <a
                          key={`${att.url}-${idx}`}
                          href={att.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={att.name}
                          className="transition-opacity hover:opacity-85"
                        >
                          {isImg ? (
                            <img
                              src={att.url}
                              alt={att.name || `Screenshot ${idx + 1}`}
                              className="w-20 h-20 object-cover rounded-lg border"
                            />
                          ) : (
                            <span className="flex items-center gap-1.5 text-xs border rounded-md px-2 py-1.5 bg-muted/50 max-w-[180px]">
                              <Paperclip className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{att.name || 'Attachment'}</span>
                            </span>
                          )}
                        </a>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* AI Conversation */}
              {selectedTicket.conversation_id && (
                <div>
                  <button
                    className="flex items-center gap-2 text-xs font-semibold text-primary hover:underline"
                    onClick={() => showConvo ? setShowConvo(false) : loadConversation()}
                  >
                    {convoLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MessageSquare className="w-3.5 h-3.5" />}
                    {showConvo ? 'Hide AI Conversation' : 'View AI Chat Conversation'}
                    {!convoLoading && (showConvo ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />)}
                  </button>
                  {showConvo && (
                    <div className="mt-2 border rounded-lg divide-y max-h-64 overflow-y-auto bg-muted/20">
                      {convoMessages.length === 0 ? (
                        <p className="text-xs text-muted-foreground p-3">No messages in conversation.</p>
                      ) : convoMessages.map((msg, i) => (
                        <div key={i} className={`p-3 text-xs ${msg.role === 'user' ? 'bg-blue-50' : 'bg-white'}`}>
                          <p className="font-semibold text-muted-foreground mb-1">{msg.role === 'user' ? '👤 User' : '🤖 Support AI'}</p>
                          {msg.role === 'assistant'
                            ? <ReactMarkdown className="prose prose-xs max-w-none text-xs">{msg.content}</ReactMarkdown>
                            : <p className="whitespace-pre-wrap">{msg.content}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Status</p>
                <Select
                  value={selectedTicket.status}
                  onValueChange={(val) => handleStatusChange(selectedTicket, val)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="open">Open</SelectItem>
                    <SelectItem value="in_progress">In Progress</SelectItem>
                    <SelectItem value="resolved">Resolved</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Admin Notes</p>
                <Textarea
                  value={adminNotes}
                  onChange={e => setAdminNotes(e.target.value)}
                  placeholder="Add internal notes..."
                  rows={3}
                  className="resize-none"
                />
              </div>

              {selectedTicket.resolved_by && (
                <p className="text-xs text-muted-foreground">
                  Resolved by {selectedTicket.resolved_by}
                  {selectedTicket.resolved_at ? ` on ${formatTimestamp(selectedTicket.resolved_at)}` : ''}
                </p>
              )}

              <div className="border-t pt-4">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">
                  Reply to {selectedReporter.name}
                </p>
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xs text-muted-foreground shrink-0 w-6">CC:</span>
                  <input
                    type="text"
                    value={replyCc}
                    onChange={e => setReplyCc(e.target.value)}
                    placeholder="email@example.com, another@example.com"
                    className="flex-1 text-xs border rounded-md px-2 py-1.5 bg-transparent focus:outline-none focus:ring-1 focus:ring-ring placeholder:text-muted-foreground"
                  />
                </div>
                <Textarea
                  value={replyMessage}
                  onChange={e => setReplyMessage(e.target.value)}
                  onPaste={handleReplyPaste}
                  placeholder={`Type your reply… or paste an image directly here`}
                  rows={3}
                  className="resize-none"
                />

                {/* Attachments preview */}
                {replyAttachments.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {replyAttachments.map((att, idx) => (
                      <div key={idx} className="flex items-center gap-1.5 bg-muted/60 border rounded-md px-2 py-1 text-xs max-w-[200px]">
                        {att.type?.startsWith('image/') ? (
                          <img src={att.url} alt={att.name} className="w-6 h-6 object-cover rounded" />
                        ) : (
                          <Paperclip className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                        )}
                        <span className="truncate flex-1">{att.name}</span>
                        <button onClick={() => setReplyAttachments(p => p.filter((_, i) => i !== idx))} className="text-muted-foreground hover:text-destructive shrink-0">
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Upload row */}
                <div className="mt-2 flex items-center gap-2">
                  <label className={`flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer hover:text-foreground border rounded-md px-2 py-1.5 transition-colors ${isUploadingAttachment ? 'opacity-50 pointer-events-none' : ''}`}>
                    {isUploadingAttachment ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Paperclip className="w-3.5 h-3.5" />}
                    Attach file
                    <input type="file" multiple className="hidden" onChange={e => handleAttachmentUpload(e.target.files)} />
                  </label>
                  <span className="text-xs text-muted-foreground">or paste an image into the text box</span>
                </div>

                <Button
                  onClick={handleSendReply}
                  disabled={(!replyMessage.trim() && replyAttachments.length === 0) || isSendingReply}
                  className="mt-2 gap-2 w-full"
                >
                  {isSendingReply ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  Send Email Reply
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setChatTicket(selectedTicket)}
                  className="mt-2 gap-2 w-full"
                >
                  <MessagesSquare className="w-4 h-4" />
                  Open Chat with {selectedReporter.name}
                </Button>
              </div>
            </div>

            <DialogFooter className="flex-col sm:flex-row gap-2">
              <Button
                variant="destructive"
                onClick={() => setShowDeleteConfirm(true)}
                disabled={deleteMutation.isPending}
                className="gap-2 sm:order-1"
              >
                {deleteMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                Delete Ticket
              </Button>
              <Button variant="outline" onClick={() => setSelectedTicket(null)} className="sm:order-2">Close</Button>
              <Button onClick={handleSaveNotes} disabled={updateMutation.isPending} className="gap-2 sm:order-3">
                {updateMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                Save Notes
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <TicketChatDialog
          ticket={chatTicket}
          reporterName={chatTicket ? resolveReporter(chatTicket, allUsers).name : ''}
          reporterEmail={chatTicket ? resolveReporter(chatTicket, allUsers).email : ''}
          open={!!chatTicket}
          onOpenChange={(v) => { if (!v) setChatTicket(null); }}
        />

        {/* Delete Confirmation Dialog */}
        <Dialog open={showDeleteConfirm} onOpenChange={setShowDeleteConfirm}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Delete Support Ticket?</DialogTitle>
            </DialogHeader>
            <div className="py-4">
              <p className="text-sm text-muted-foreground">
                Are you sure you want to delete this ticket from <strong className="font-medium">{selectedReporter.name}</strong>?
                This action cannot be undone.
              </p>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowDeleteConfirm(false)}>Cancel</Button>
              <Button variant="destructive" onClick={handleDelete} disabled={deleteMutation.isPending}>
                {deleteMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                Delete
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        </>
      )}
    </div>
  );
}