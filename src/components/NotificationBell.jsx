import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Bell } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { createPortal } from 'react-dom';

export default function NotificationBell({ userEmail }) {
  const [notifications, setNotifications] = useState([]);
  const [open, setOpen] = useState(false);
  const [dropdownPos, setDropdownPos] = useState({ top: 0, left: 0 });
  const ref = useRef(null);
  const buttonRef = useRef(null);
  const navigate = useNavigate();

  const unread = notifications.filter(n => !n.read);

  const fetchNotifications = async () => {
    if (!userEmail) return;
    const data = await base44.entities.Notification.filter(
      { user_email: userEmail },
      '-created_date',
      50
    );
    setNotifications(data);
  };

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 30000);
    return () => clearInterval(interval);
  }, [userEmail]);

  // Close on outside click
  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleOpen = async () => {
    if (!open && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      setDropdownPos({ top: rect.bottom + 8, left: Math.max(8, rect.right - 320) });
    }
    setOpen(prev => !prev);
    // Mark all as read
    if (unread.length > 0) {
      for (const n of unread) {
        await base44.entities.Notification.update(n.id, { read: true });
      }
      setNotifications(prev => prev.map(n => ({ ...n, read: true })));
    }
  };

  const handleClick = (n) => {
    if (n.quote_id) {
      if (n.type === 'po_message') {
        navigate(`/material-order/${n.quote_id}`);
      } else {
        navigate(`/quote/${n.quote_id}`);
      }
    }
    setOpen(false);
  };

  const typeStyles = {
    pending_approval: 'bg-amber-50 text-amber-700',
    approved: 'bg-emerald-50 text-emerald-700',
    rejected: 'bg-red-50 text-red-700',
    po_message: 'bg-blue-50 text-blue-700',
  };

  const typeLabel = {
    pending_approval: 'Pending',
    approved: 'Approved',
    rejected: 'Rejected',
    po_message: 'Message',
  };

  return (
    <div className="relative" ref={ref}>
      <button
        ref={buttonRef}
        onClick={handleOpen}
        className="relative p-2 rounded-lg text-sidebar-foreground/60 hover:text-sidebar-foreground hover:bg-sidebar-accent transition-all"
      >
        <Bell className="w-5 h-5" />
        {unread.length > 0 && (
          <span className="absolute top-1 right-1 w-2 h-2 bg-red-500 rounded-full" />
        )}
      </button>

      {open && createPortal(
        <div
          style={{ position: 'fixed', top: dropdownPos.top, left: dropdownPos.left, zIndex: 9999, width: 320 }}
          className="bg-popover border border-border rounded-xl shadow-xl overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-border flex items-center justify-between">
            <span className="text-sm font-semibold">Notifications</span>
            {unread.length === 0 && (
              <span className="text-xs text-muted-foreground">All caught up</span>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="px-4 py-6 text-center text-sm text-muted-foreground">
                No notifications yet
              </div>
            ) : (
              notifications.map(n => (
                <button
                  key={n.id}
                  onClick={() => handleClick(n)}
                  className={`w-full text-left px-4 py-3 border-b border-border/50 hover:bg-muted/30 transition-colors ${!n.read ? 'bg-muted/20' : ''}`}
                >
                  <div className="flex items-start gap-2">
                    <span className={`text-xs font-medium px-1.5 py-0.5 rounded shrink-0 mt-0.5 ${typeStyles[n.type]}`}>
                      {typeLabel[n.type]}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-foreground leading-snug">{n.message}</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {n.created_date ? format(new Date(n.created_date), 'MMM d, h:mm a') : ''}
                      </p>
                    </div>
                    {!n.read && (
                      <span className="w-2 h-2 bg-red-500 rounded-full shrink-0 mt-1" />
                    )}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}