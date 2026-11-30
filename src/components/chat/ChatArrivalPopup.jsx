import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { formatPersonName } from '@/lib/displayName';
import { MessagesSquare, X } from 'lucide-react';

const AUTO_DISMISS_MS = 12000;
const MAX_POPUPS = 3;

const initialsOf = (name = '') => {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return parts.slice(0, 2).map((p) => p[0]).join('').toUpperCase();
};

/**
 * Live chat arrival popup. While the app is open, any chat message written to a
 * support ticket the signed-in user belongs to (as the requestor, or as an admin
 * receiving a requestor's message) pops up in the corner. Selecting it opens that
 * ticket's chat thread.
 */
export default function ChatArrivalPopup() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [popups, setPopups] = useState([]);
  const timers = useRef({});

  const dismiss = (id) => {
    setPopups((prev) => prev.filter((p) => p.id !== id));
    if (timers.current[id]) {
      clearTimeout(timers.current[id]);
      delete timers.current[id];
    }
  };

  useEffect(() => {
    if (!user?.email) return;

    const unsubscribe = base44.entities.SupportTicketMessage.subscribe((event) => {
      if (event?.type !== 'create' || !event.data) return;
      const msg = event.data;
      if (!msg.ticket_id || !msg.body) return;
      if (msg.author_email === user.email) return;

      const forReporter = msg.reporter_email === user.email;
      const forAdmin = user.role === 'admin' && msg.author_role === 'reporter';
      if (!forReporter && !forAdmin) return;

      const id = msg.id || `${msg.ticket_id}-${Date.now()}`;
      const sender = formatPersonName(msg.author_name) || msg.author_email || 'Support';
      const entry = { id, ticketId: msg.ticket_id, sender, body: msg.body };

      setPopups((prev) => [...prev.filter((p) => p.id !== id), entry].slice(-MAX_POPUPS));
      timers.current[id] = setTimeout(() => dismiss(id), AUTO_DISMISS_MS);
    });

    const pending = timers.current;
    return () => {
      unsubscribe?.();
      Object.values(pending).forEach(clearTimeout);
    };
  }, [user?.email, user?.role]);

  const openChat = (popup) => {
    const path = user?.role === 'admin' ? '/support-tickets' : '/support';
    navigate(`${path}?chat=${popup.ticketId}`);
  };

  if (popups.length === 0) return null;

  return createPortal(
    <div className="print-hide fixed right-3 sm:right-4 bottom-20 md:bottom-6 z-[70] flex flex-col gap-2 w-[calc(100vw-1.5rem)] sm:w-80">
      {popups.map((popup) => (
        <div
          key={popup.id}
          role="button"
          tabIndex={0}
          onClick={() => {
            dismiss(popup.id);
            openChat(popup);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              dismiss(popup.id);
              openChat(popup);
            }
          }}
          className="group relative cursor-pointer rounded-xl border border-border bg-card text-left shadow-lg shadow-black/10 overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-300 hover:border-primary/40 transition-colors"
        >
          <span className="absolute inset-y-0 left-0 w-1 bg-primary" aria-hidden="true" />
          <div className="flex gap-3 p-3 pl-4">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary text-xs font-bold">
              {initialsOf(popup.sender)}
            </div>
            <div className="min-w-0 flex-1 pr-5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <MessagesSquare className="w-3 h-3 text-primary" />
                New chat message
              </div>
              <p className="mt-0.5 truncate text-sm font-semibold text-foreground">{popup.sender}</p>
              <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-muted-foreground">{popup.body}</p>
              <p className="mt-1.5 text-[11px] font-medium text-primary group-hover:underline">Open chat</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={(e) => {
              e.stopPropagation();
              dismiss(popup.id);
            }}
            className="absolute right-1.5 top-1.5 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>,
    document.body
  );
}