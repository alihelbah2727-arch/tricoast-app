import React, { useState, useEffect, useRef } from 'react';
import { Bell } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { createPortal } from 'react-dom';

export default function NotificationBell({ userEmail }) {
  const [notifications, setNotifications] = useState([]);
  const [open, setOpen] = useState(false);
  const [dropdownPos, setDropdownPos] = useState({ top: 0, left: 0 });
  const buttonRef = useRef(null);
  const dropdownRef = useRef(null);
  const navigate = useNavigate();

  const unread = notifications.filter(n => !n.read);

  const fetchNotifications = async () => {
    if (!userEmail) return;
    try {
      const data = await base44.entities.Notification.filter(
        { user_email: userEmail },
        '-created_date',
        50
      );
      setNotifications(data);
    } catch {
      // silently ignore network errors
    }
  };

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 30000);
    return () => clearInterval(interval);
  }, [userEmail]);

  // Close on outside click — must check both button and dropdown
  useEffect(() => {
    if (!open) return;
    const handler = (e) => {
      if (
        buttonRef.current && buttonRef.current.contains(e.target)
      ) return;
      if (
        dropdownRef.current && dropdownRef.current.contains(e.target)
      ) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const handleOpen = async () => {
    if (buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      const dropdownHeight = 340;
      const spaceBelow = window.innerHeight - rect.bottom;
      const top = spaceBelow < dropdownHeight
        ? rect.top - dropdownHeight - 8
        : rect.bottom + 8;
      const dropdownWidth = 320;
      const left = Math.min(rect.right - dropdownWidth, window.innerWidth - dropdownWidth - 8);
      setDropdownPos({ top, left: Math.max(8, left) });
    }
    const next = !open;
    setOpen(next);

    if (next && unread.length > 0) {
      for (const n of unread) {
        await base44.entities.Notification.update(n.id, { read: true });
      }
      setNotifications(prev => prev.map(n => ({ ...n, read: true })));
    }
  };

  const handleClear = async () => {
    if (notifications.length === 0) return;
    await base44.entities.Notification.deleteMany({ user_email: userEmail });
    setNotifications([]);
  };

  const handleClick = (n) => {
    setOpen(false);
    if (n.quote_id) {
      if (n.type === 'po_message') {
        navigate(`/material-order/${n.quote_id}`);
      } else {
        navigate(`/quote/${n.quote_id}`);
      }
    }
  };

  const typeStyles = {
    pending_approval: 'bg-amber-50 text-amber-700',
    approved: 'bg-emerald-50 text-emerald-700',
    rejected: 'bg-red-50 text-red-700',
    po_message: 'bg-blue-50 text-blue-700',
    scheduling: 'bg-purple-50 text-purple-700',
  };

  const typeLabel = {
    pending_approval: 'Pending',
    approved: 'Approved',
    rejected: 'Rejected',
    po_message: 'PO',
    scheduling: 'Scheduling',
  };

  return (
    <>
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
          ref={dropdownRef}
          style={{
            position: 'fixed',
            top: dropdownPos.top,
            left: dropdownPos.left,
            zIndex: 99999,
            width: 320,
          }}
          className="bg-white border border-gray-200 rounded-xl shadow-2xl overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-white">
            <span className="text-sm font-semibold text-gray-900">Notifications</span>
            {notifications.length > 0 ? (
              <button
                onClick={handleClear}
                className="text-xs text-red-600 hover:text-red-700 hover:underline font-medium"
              >
                Clear all
              </button>
            ) : (
              unread.length === 0 && (
                <span className="text-xs text-gray-400">All caught up</span>
              )
            )}
          </div>

          <div className="max-h-80 overflow-y-auto bg-white">
            {notifications.length === 0 ? (
              <div className="px-4 py-6 text-center text-sm text-gray-400">
                No notifications yet
              </div>
            ) : (
              notifications.map(n => (
                <button
                  key={n.id}
                  onClick={() => handleClick(n)}
                  className={`w-full text-left px-4 py-3 border-b border-gray-100 hover:bg-gray-50 transition-colors ${!n.read ? 'bg-gray-50' : 'bg-white'}`}
                >
                  <div className="flex items-start gap-2">
                    <span className={`text-xs font-medium px-1.5 py-0.5 rounded shrink-0 mt-0.5 ${typeStyles[n.type] || 'bg-gray-100 text-gray-600'}`}>
                      {typeLabel[n.type] || n.type}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-gray-800 leading-snug">{n.message}</p>
                      <p className="text-xs text-gray-400 mt-1">
                        {n.created_date ? format(new Date(n.created_date), 'MMM d, h:mm a') : ''}
                      </p>
                    </div>
                    {!n.read && (
                      <span className="w-2 h-2 bg-red-500 rounded-full shrink-0 mt-1 flex-shrink-0" />
                    )}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}