import React, { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Send, Plus, Hammer, Download, ExternalLink } from 'lucide-react';
import MessageBubble from '@/components/agent/MessageBubble';

const AGENT_NAME = 'rough_materials_advisor';

export default function RoughMaterialsAdvisor() {
  const [conversations, setConversations] = useState([]);
  const [activeConversation, setActiveConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef(null);

  // Auto-start from ?quote= param
  const autoStarted = useRef(false);
  useEffect(() => {
    loadConversations().then(async () => {
      const params = new URLSearchParams(window.location.search);
      const quoteNum = params.get('quote');
      if (quoteNum && !autoStarted.current) {
        autoStarted.current = true;
        const conv = await base44.agents.createConversation({
          agent_name: AGENT_NAME,
          metadata: { name: `${quoteNum} Rough Materials` },
        });
        setActiveConversation(conv);
        setMessages(conv.messages || []);
        setConversations(prev => [conv, ...prev]);
        setSending(true);
        await base44.agents.addMessage(conv, {
          role: 'user',
          content: `Generate rough materials for quote ${quoteNum}`,
        });
        setSending(false);
        // Clean the URL
        window.history.replaceState({}, '', window.location.pathname);
      }
    });
  }, []);

  useEffect(() => {
    if (!activeConversation) return;
    const unsub = base44.agents.subscribeToConversation(activeConversation.id, (data) => {
      setMessages(data.messages || []);
    });
    return unsub;
  }, [activeConversation?.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const loadConversations = async () => {
    const list = await base44.agents.listConversations({ agent_name: AGENT_NAME });
    setConversations(list || []);
  };

  const startNewConversation = async () => {
    const conv = await base44.agents.createConversation({
      agent_name: AGENT_NAME,
      metadata: { name: `Session ${new Date().toLocaleDateString()}` },
    });
    setActiveConversation(conv);
    setMessages(conv.messages || []);
    setConversations(prev => [conv, ...prev]);
  };

  const selectConversation = async (conv) => {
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

  // Find the most recent Google Sheets URL from agent tool call results
  const sheetsUrl = (() => {
    if (!messages.length) return null;
    for (let i = messages.length - 1; i >= 0; i--) {
      const msg = messages[i];
      if (msg.tool_calls) {
        for (const tc of msg.tool_calls) {
          if (tc.name === 'updateRoughMaterialSheet' && tc.results) {
            try {
              const res = typeof tc.results === 'string' ? JSON.parse(tc.results) : tc.results;
              if (res?.spreadsheet_url) return res.spreadsheet_url;
            } catch {}
          }
        }
      }
    }
    return null;
  })();

  // Export material data from messages as CSV
  const exportCSV = () => {
    // Collect all markdown tables from assistant messages
    const rows = [['Description', 'SKU', 'Store Qty', 'Shop Qty', 'Colour', 'Unit', 'Unit Price', 'Notes']];
    let foundTable = false;

    for (const msg of messages) {
      if (msg.role !== 'assistant' || !msg.content) continue;
      // Extract markdown table rows
      const lines = msg.content.split('\n');
      let inTable = false;
      for (const line of lines) {
        if (line.trim().startsWith('|') && line.includes('|')) {
          if (line.includes('---')) continue; // separator row
          const cells = line.split('|').map(c => c.trim()).filter(Boolean);
          if (cells.length >= 2) {
            inTable = true;
            foundTable = true;
            rows.push(cells);
          }
        } else if (inTable) {
          inTable = false;
        }
      }
      // Also try tool call results
      if (msg.tool_calls) {
        for (const tc of msg.tool_calls) {
          if (tc.name === 'updateRoughMaterialSheet' && tc.results) {
            try {
              const res = typeof tc.results === 'string' ? JSON.parse(tc.results) : tc.results;
              if (res?.materials_written > 0) foundTable = true;
            } catch {}
          }
        }
      }
    }

    if (!foundTable && rows.length === 1) {
      alert('No material table found in this conversation yet. Ask the agent to generate the rough materials list first.');
      return;
    }

    const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rough-materials-${activeConversation?.metadata?.name || 'export'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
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
        <div className="flex-1 overflow-y-auto divide-y">
          {conversations.map(c => (
            <button
              key={c.id}
              onClick={() => selectConversation(c)}
              className={`w-full text-left px-3 py-2.5 text-xs hover:bg-muted transition-colors ${activeConversation?.id === c.id ? 'bg-muted font-semibold' : ''}`}
            >
              <p className="truncate font-medium">{c.metadata?.name || 'Session'}</p>
              <p className="text-muted-foreground text-[10px] mt-0.5">
                {new Date(c.created_date).toLocaleDateString()}
              </p>
            </button>
          ))}
          {conversations.length === 0 && (
            <p className="text-xs text-muted-foreground text-center p-4">No sessions yet</p>
          )}
        </div>
      </div>

      {/* Main chat area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <div className="border-b px-5 py-3 flex items-center gap-3 bg-card">
          <div className="w-8 h-8 rounded-lg bg-amber-100 flex items-center justify-center">
            <Hammer className="w-4 h-4 text-amber-700" />
          </div>
          <div className="flex-1">
            <h1 className="text-sm font-bold">Rough Materials Advisor</h1>
            <p className="text-xs text-muted-foreground">AI-powered rough materials selection assistant</p>
          </div>
          {activeConversation && (
            <div className="flex items-center gap-2">
              {sheetsUrl && (
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5 text-xs"
                  onClick={() => window.open(sheetsUrl, '_blank')}
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Sheet
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 text-xs"
                onClick={exportCSV}
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </Button>
            </div>
          )}
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {!activeConversation && (
            <div className="flex flex-col items-center justify-center h-full text-center gap-3">
              <div className="w-14 h-14 rounded-2xl bg-amber-100 flex items-center justify-center">
                <Hammer className="w-7 h-7 text-amber-700" />
              </div>
              <div>
                <p className="font-semibold text-sm">Ready to help with rough materials</p>
                <p className="text-xs text-muted-foreground mt-1 max-w-xs">
                  Tell me the renovation type and I'll recommend the right rough materials by trade (Plumbing, Electrical, General).
                </p>
              </div>
              <Button onClick={startNewConversation} size="sm" className="gap-2 mt-1">
                <Plus className="w-4 h-4" /> Start a session
              </Button>
            </div>
          )}
          {messages.map((msg, i) => (
            <MessageBubble key={i} message={msg} />
          ))}
          <div ref={bottomRef} />
        </div>

        {/* Input */}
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
      </div>
    </div>
  );
}