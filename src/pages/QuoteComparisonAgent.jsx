import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ArrowLeft, Send, Upload, FileText, MessageSquare, Loader2, CheckCircle, XCircle } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { toast } from 'sonner';

export default function QuoteComparisonAgent() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [conversation, setConversation] = useState(null);
  const [uploadingFile, setUploadingFile] = useState(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStatus, setUploadStatus] = useState('idle'); // 'idle' | 'uploading' | 'analyzing' | 'complete' | 'error'
  const messagesEndRef = useRef(null);
  const fileInputRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    const initConversation = async () => {
      try {
        const conv = await base44.agents.createConversation({
          agent_name: 'quote_comparison_agent',
          metadata: {
            name: `Quote Comparison - ${user?.full_name || user?.email}`,
            description: 'Compare Tri Coast quote with competitor quotes',
          },
        });
        setConversation(conv);
        
        if (conv.messages?.length === 0) {
          setMessages([{
            role: 'assistant',
            content: "Hello! I'm your Tri Coast Renovations quote comparison assistant. I can help you understand how our quote compares to competitors.\n\nTo get started, you can:\n1. Upload a competitor's quote document (PDF, image, etc.)\n2. Tell me your Tri Coast quote number\n3. Ask me any questions about our services\n\nHow can I help you today?",
          }]);
        } else {
          setMessages(conv.messages || []);
        }
      } catch (error) {
        console.error('Failed to initialize conversation:', error);
        toast.error('Failed to start conversation');
      }
    };
    initConversation();
  }, [user]);

  const handleSendMessage = async () => {
    if ((!input.trim() && !uploadingFile) || !conversation || isLoading) return;

    const userMessage = {
      role: 'user',
      content: input.trim(),
    };

    console.log('Sending message:', { content: userMessage.content, file_urls: uploadingFile ? [uploadingFile] : [] });
    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setIsLoading(true);

    try {
      // If there's a file uploaded, analyze it first
      if (uploadingFile && uploadingFile !== 'uploading') {
        setUploadStatus('analyzing');
        try {
          const analysisResult = await base44.functions.invoke('analyzeCompetingQuote', {
            file_url: uploadingFile,
            file_name: 'competitor_quote',
          });
          console.log('Analysis result:', analysisResult);
          
          // Add the analysis result as assistant message
          const analysisMessage = {
            role: 'assistant',
            content: JSON.stringify(analysisResult.data),
          };
          await base44.agents.addMessage(conversation, analysisMessage);
          setUploadStatus('complete');
        } catch (analysisError) {
          console.error('Analysis failed:', analysisError);
          setUploadStatus('error');
          toast.error('Failed to analyze document');
        }
      }
      
      // Add user message if there's text content
      if (userMessage.content) {
        await base44.agents.addMessage(conversation, {
          role: 'user',
          content: userMessage.content,
          file_urls: uploadingFile && uploadingFile !== 'uploading' ? [uploadingFile] : [],
        });
      }

      const freshConv = await base44.agents.getConversation(conversation.id);
      console.log('Got conversation:', freshConv);
      setMessages(freshConv.messages || []);
      setConversation(freshConv);
    } catch (error) {
      console.error('Failed to send message:', error);
      setUploadStatus('error');
      toast.error('Failed to send message: ' + (error.message || 'Unknown error'));
      setMessages(prev => prev.slice(0, -1));
    } finally {
      setIsLoading(false);
      setUploadingFile(null);
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    console.log('Starting file upload:', file.name, file.type, file.size);
    setUploadingFile('uploading');
    setUploadStatus('uploading');
    setUploadProgress(0);
    setIsLoading(true);

    try {
      // Simulate progress during file read
      setUploadProgress(20);
      
      // Read file as base64
      const reader = new FileReader();
      const base64Promise = new Promise((resolve, reject) => {
        reader.onload = () => {
          setUploadProgress(50);
          resolve(reader.result);
        };
        reader.onerror = () => {
          console.error('FileReader error:', reader.error);
          reject(reader.error);
        };
        reader.readAsDataURL(file);
      });
      
      const base64Data = await base64Promise;
      console.log('Base64 data ready, length:', base64Data.length);
      
      // Upload using Base44 SDK
      console.log('Calling UploadFile integration...');
      try {
        const result = await base44.integrations.Core.UploadFile({
          file: base64Data,
        });
        console.log('UploadFile result:', result);
        const file_url = result?.file_url;
        
        if (!file_url) {
          throw new Error('Upload failed - no file_url in response');
        }

        setUploadProgress(100);
        setUploadStatus('complete');
        setUploadingFile(file_url);
        setInput(`I've uploaded a competitor quote document: ${file.name}. Please analyze it and compare it with Tri Coast's offerings.`);
        toast.success('File uploaded successfully');
      } catch (uploadError) {
        console.error('UploadFile integration error:', uploadError);
        throw uploadError;
      }
    } catch (error) {
      console.error('File upload failed:', error);
      setUploadStatus('error');
      toast.error('Failed to upload file: ' + (error.message || 'Unknown error'));
      setUploadingFile(null);
    } finally {
      setIsLoading(false);
    }
  };

  const verdictColors = {
    better: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    worse: 'bg-red-50 text-red-700 border-red-200',
    neutral: 'bg-slate-50 text-slate-700 border-slate-200',
  };

  const renderMessageContent = (content) => {
    try {
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const data = JSON.parse(jsonMatch[0]);
        if (data.summary && data.comparison) {
          return (
            <div className="space-y-4">
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                <h4 className="font-semibold text-blue-900 mb-2">Summary</h4>
                <p className="text-sm text-blue-800">{data.summary}</p>
              </div>

              <div>
                <h4 className="font-semibold mb-3">Comparison Breakdown</h4>
                <div className="space-y-2">
                  {data.comparison.map((item, idx) => (
                    <div key={idx} className={`border rounded-lg p-3 ${verdictColors[item.verdict] || 'bg-white'}`}>
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-semibold text-sm">{item.label}</span>
                        <span className="text-xs font-medium px-2 py-0.5 rounded-full border capitalize">
                          {item.verdict === 'better' ? '✓ Tri Coast Better' : 
                           item.verdict === 'worse' ? '✗ Competitor Better' : '= Similar'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div>
                          <span className="text-muted-foreground">Competitor:</span>
                          <p className="font-medium mt-0.5">{item.competitor}</p>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Tri Coast:</span>
                          <p className="font-medium mt-0.5">{item.us}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {data.our_advantages?.length > 0 && (
                <div className="bg-gradient-to-r from-primary/5 to-primary/10 border border-primary/20 rounded-lg p-4">
                  <h4 className="font-semibold text-primary mb-3 flex items-center gap-2">
                    <MessageSquare className="w-4 h-4" />
                    Why Choose Tri Coast
                  </h4>
                  <ul className="space-y-1.5">
                    {data.our_advantages.map((adv, idx) => (
                      <li key={idx} className="text-sm flex items-start gap-2">
                        <span className="text-primary mt-0.5">•</span>
                        <span>{adv}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          );
        }
      }
    } catch (e) {
      // Not JSON, render as markdown
    }

    return (
      <div className="prose prose-sm max-w-none">
        {content.split('\n').map((line, i) => (
          <p key={i} className="mb-2 last:mb-0">{line}</p>
        ))}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-5xl mx-auto p-6">
        <div className="flex items-center gap-3 mb-6">
          <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div className="p-2.5 rounded-xl bg-primary/10">
            <FileText className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Quote Comparison Assistant</h1>
            <p className="text-sm text-muted-foreground">AI-powered competitor quote analysis</p>
          </div>
        </div>

        <Card className="flex flex-col h-[calc(100vh-200px)]">
          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'assistant' && (
                  <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                    <MessageSquare className="w-4 h-4 text-primary" />
                  </div>
                )}
                <div
                  className={`max-w-[75%] rounded-2xl px-4 py-3 ${
                    msg.role === 'user'
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-white border border-border'
                  }`}
                >
                  {renderMessageContent(msg.content)}
                </div>
              </div>
            ))}
            {isLoading && (
              <div className="flex gap-3">
                <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                  <Loader2 className="w-4 h-4 text-primary animate-spin" />
                </div>
                <div className="bg-white border border-border rounded-2xl px-4 py-3">
                  <p className="text-sm text-muted-foreground">Analyzing...</p>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <div className="border-t p-4">
            {uploadStatus !== 'idle' && (
              <div className="mb-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium">
                    {uploadStatus === 'uploading' && 'Uploading document...'}
                    {uploadStatus === 'analyzing' && 'Analyzing competitor quote...'}
                    {uploadStatus === 'complete' && 'Analysis complete'}
                    {uploadStatus === 'error' && 'Upload failed'}
                  </span>
                  {uploadStatus === 'uploading' && (
                    <Loader2 className="w-4 h-4 animate-spin text-primary" />
                  )}
                  {uploadStatus === 'analyzing' && (
                    <Loader2 className="w-4 h-4 animate-spin text-primary" />
                  )}
                  {uploadStatus === 'complete' && (
                    <CheckCircle className="w-4 h-4 text-emerald-600" />
                  )}
                  {uploadStatus === 'error' && (
                    <XCircle className="w-4 h-4 text-red-600" />
                  )}
                </div>
                <div className="h-2 bg-muted rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-500 ${
                      uploadStatus === 'error' ? 'bg-red-500' :
                      uploadStatus === 'complete' ? 'bg-emerald-500' :
                      'bg-primary'
                    }`}
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}
            <div className="flex gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
                onChange={handleFileUpload}
                className="hidden"
              />
              <Button
                variant="outline"
                size="icon"
                onClick={() => fileInputRef.current?.click()}
                disabled={isLoading}
                className="shrink-0"
              >
                <Upload className="w-4 h-4" />
              </Button>
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleSendMessage()}
                placeholder="Type your message or upload a competitor quote..."
                disabled={isLoading}
                className="flex-1"
              />
              <Button
                onClick={handleSendMessage}
                disabled={isLoading || (!input.trim() && !uploadingFile)}
                className="shrink-0 gap-2"
              >
                <Send className="w-4 h-4" />
                Send
              </Button>
            </div>
          </div>
        </Card>

        <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3">
          <Button
            variant="outline"
            className="justify-start gap-2 h-auto py-3"
            onClick={() => setInput('What are Tri Coast\'s key advantages over competitors?')}
          >
            <MessageSquare className="w-4 h-4" />
            <span className="text-sm">Ask about our advantages</span>
          </Button>
          <Button
            variant="outline"
            className="justify-start gap-2 h-auto py-3"
            onClick={() => setInput('How do your payment terms compare to other contractors?')}
          >
            <MessageSquare className="w-4 h-4" />
            <span className="text-sm">Compare payment terms</span>
          </Button>
          <Button
            variant="outline"
            className="justify-start gap-2 h-auto py-3"
            onClick={() => setInput('What warranties do you offer?')}
          >
            <MessageSquare className="w-4 h-4" />
            <span className="text-sm">Ask about warranties</span>
          </Button>
        </div>
      </div>
    </div>
  );
}