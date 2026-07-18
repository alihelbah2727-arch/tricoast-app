import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { CheckCircle2, XCircle, Loader2, ThumbsUp, ThumbsDown } from 'lucide-react';

export default function VocResponse() {
  const params = new URLSearchParams(window.location.search);
  const pathParts = window.location.pathname.split('/');
  const quoteId = pathParts[pathParts.length - 1];
  const response = params.get('response'); // 'approved' or 'declined'

  const [status, setStatus] = useState('loading'); // loading | success | error | already_done
  const [errorMsg, setErrorMsg] = useState('');
  const [customerEmailSent, setCustomerEmailSent] = useState(false);

  useEffect(() => {
    if (!quoteId || !response) {
      setStatus('error');
      setErrorMsg('Invalid link. Missing quote ID or response.');
      return;
    }

    (async () => {
      try {
        // Check if already responded
        const quote = await base44.asServiceRole.entities.Quote.get(quoteId);
        if (quote && quote.voc_review_status !== 'requested') {
          setStatus('already_done');
          return;
        }

        const res = await base44.functions.invoke('processVocResponse', {
          quote_id: quoteId,
          response,
        });

        if (res.data?.success) {
          setCustomerEmailSent(res.data.customer_email_sent);
          setStatus('success');
        } else {
          setErrorMsg(res.data?.error || 'Something went wrong.');
          setStatus('error');
        }
      } catch (err) {
        setErrorMsg(err.message || 'Something went wrong.');
        setStatus('error');
      }
    })();
  }, [quoteId, response]);

  const isApproved = response === 'approved';

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="max-w-md w-full">
        {/* Header */}
        <div className="bg-secondary rounded-t-xl p-6 text-center">
          <h1 className="text-white text-xl font-bold">Tri Coast Renovations</h1>
          <p className="text-secondary-foreground/70 text-sm mt-1">VOC Review Portal</p>
        </div>

        <div className="bg-white rounded-b-xl shadow-xl p-8 text-center">
          {status === 'loading' && (
            <div className="space-y-4">
              <Loader2 className="w-12 h-12 animate-spin text-primary mx-auto" />
              <p className="text-muted-foreground">Processing your response…</p>
            </div>
          )}

          {status === 'success' && isApproved && (
            <div className="space-y-4">
              <div className="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center mx-auto">
                <ThumbsUp className="w-8 h-8 text-emerald-600" />
              </div>
              <h2 className="text-xl font-bold text-foreground">Thank You!</h2>
              <p className="text-muted-foreground text-sm leading-relaxed">
                You've approved sending the VOC survey to the customer.
              </p>
              {customerEmailSent && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 text-left">
                  <div className="flex items-center gap-2 mb-1">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="text-sm font-semibold text-emerald-700">Customer email sent</span>
                  </div>
                  <p className="text-xs text-emerald-600 ml-6">
                    A satisfaction survey has been sent to the customer. Their reply will go directly to your inbox.
                  </p>
                </div>
              )}
            </div>
          )}

          {status === 'success' && !isApproved && (
            <div className="space-y-4">
              <div className="w-16 h-16 bg-amber-100 rounded-full flex items-center justify-center mx-auto">
                <ThumbsDown className="w-8 h-8 text-amber-600" />
              </div>
              <h2 className="text-xl font-bold text-foreground">Response Recorded</h2>
              <p className="text-muted-foreground text-sm leading-relaxed">
                You've indicated the customer is not ready to receive a VOC survey at this time. No email has been sent to the customer.
              </p>
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 text-sm text-amber-700">
                The VOC review has been marked as declined in the system.
              </div>
            </div>
          )}

          {status === 'already_done' && (
            <div className="space-y-4">
              <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8 text-blue-600" />
              </div>
              <h2 className="text-xl font-bold text-foreground">Already Responded</h2>
              <p className="text-muted-foreground text-sm">
                This VOC review request has already been responded to. No further action is needed.
              </p>
            </div>
          )}

          {status === 'error' && (
            <div className="space-y-4">
              <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto">
                <XCircle className="w-8 h-8 text-red-600" />
              </div>
              <h2 className="text-xl font-bold text-foreground">Something Went Wrong</h2>
              <p className="text-muted-foreground text-sm">{errorMsg}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}