import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Bell, Pin, Volume2, VolumeX, BellRing } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { createPortal } from 'react-dom';

// High-priority types trigger the chime + browser push & get red accent styling
const HIGH_PRIORITY_TYPES = new Set(['pending_approval', 'rejected']);

const isHighPriority = (type) => HIGH_PRIORITY_TYPES.has(type);

const typeStyles = {
  pending_approval: 'bg-amber-50 text-amber-700',
  approved: 'bg-emerald-50 text-emerald-700',
  rejected: 'bg-red-50 text-red-700',
  po_message: 'bg-blue-50 text-blue-700',
  scheduling: 'bg-purple-50 text-purple-700',
  mention: 'bg-violet-50 text-violet-700',
  comment: 'bg-teal-50 text-teal-700',
};

const typeLabel = {
  pending_approval: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  po_message: 'PO',
  scheduling: 'Scheduling',
  mention: 'Mention',
  comment: 'Comment',
};

// Subtle two-note chime via Web Audio API (no asset files needed)
const playChime = () => {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    const notes = [880, 1174.66]; // A5 -> D6
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.12);
      const t = now + i * 0.12;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.start(t);
      osc.stop(t + 0.45);
    });
    setTimeout(() => ctx.close().catch(() => {}), 800);
  } catch {
    // ignore — audio is best-effort
  }
};

export default function NotificationBell({ userEmail }) {
  const [notifications, setNotifications] = useState([]);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('all');
  const [dropdownPos, setDropdownPos] = useState({ top: 0, left: 0 });
  const [pushPermission, setPushPermission] = useState(
    typeof Notification !== 'undefined' ? Notification.permission : 'denied'
  );
  const [soundEnabled, setSoundEnabled] = useState(() => {
    try { return localStorage.getItem('notif_sound') !== 'off'; } catch { return true; }
  });
  const buttonRef = useRef(null);
  const dropdownRef = useRef(null);
  const seenIdsRef = useRef(new Set());
  const initializedRef = useRef(false);
  const navigate = useNavigate();

  const unread = notifications.filter(n => !n.read);
  const filtered = filter === 'mentions'
    ? notifications.filter(n => n.type === 'mention')
    : filter === 'comments'
    ? notifications.filter(n => n.type === 'comment')
    : filter === 'alerts'
    ? notifications.filter(n => n.type !== 'mention' && n.type !== 'comment')
    : notifications;

  const onNewHighPriority = useCallback((items) => {
    if (!items || items.length === 0) return;
    if (soundEnabled) playChime();
    if (typeof Notification === 'undefined') return;
    const tabInactive = document.hidden || !document.hasFocus();
    if (!tabInactive || Notification.permission !== 'granted') return;
    items.forEach((n) => {
      try {
        const notif = new Notification('Tri Coast OS — New alert', {
          body: n.message,
          tag: n.id,
          icon: '/favicon.ico',
        });
        notif.onclick = () => {
          window.focus();
          notif.close();
          if (n.quote_id) {
            navigate(n.type === 'po_message' ? `/material-order/${n.quote_id}` : `/quote/${n.quote_id}`);
          }
        };
        setTimeout(() => notif.close(), 8000);
      } catch {
        // ignore
      }
    });
  }, [soundEnabled, navigate]);

  const fetchNotifications = useCallback(async () => {
    if (!userEmail) return;
    try {
      const data = await base44.entities.Notification.filter(
        { user_email: userEmail },
        '-created_date',
        50
      );
      let newHigh = [];
      if (initializedRef.current) {
        newHigh = data.filter(n => !seenIdsRef.current.has(n.id) && !n.read && isHighPriority(n.type));
      }
      const nextSeen = new Set(seenIdsRef.current);
      data.forEach(n => nextSeen.add(n.id));
      seenIdsRef.current = nextSeen;
      setNotifications(data);
      if (!initializedRef.current) {
        initializedRef.current = true;
      } else if (newHigh.length > 0) {
        onNewHighPriority(newHigh);
      }
    } catch {
      // silently ignore network errors
    }
  }, [userEmail, onNewHighPriority]);

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 30000);
    return () => clearInterval(interval);
  }, [fetchNotifications]);

  // Push realtime create events as well
  useEffect(() => {
    const unsubscribe = base44.entities.Notification.subscribe((event) => {
      if (event && event.type === 'create' && event.data) {
        if (event.data.user_email !== userEmail) return;
        fetchNotifications();
      }
    });
    return () => { if (typeof unsubscribe === 'function') unsubscribe(); };
  }, [userEmail, fetchNotifications]);

  // Close on outside click — must check both button and dropdown
  useEffect(() => {
    if (!open) return;
    const handler = (e) => {
      if (buttonRef.current && buttonRef.current.contains(e.target)) return;
      if (dropdownRef.current && dropdownRef.current.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const handleOpen = async () => {
    if (buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      const dropdownHeight = 360;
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
        if (n.type === 'mention') continue; // keep mentions unread until opened from the Mentions page
        await base44.entities.Notification.update(n.id, { read: true });
      }
      setNotifications(prev => prev.map(n => ({ ...n, read: n.type === 'mention' ? n.read : true })));
    }
  };

  const toggleSound = () => {
    setSoundEnabled(prev => {
      const next = !prev;
      try { localStorage.setItem('notif_sound', next ? 'on' : 'off'); } catch {}
      return next;
    });
  };

  const requestPushPermission = async () => {
    if (typeof Notification === 'undefined') return;
    try {
      const result = await Notification.requestPermission();
      setPushPermission(result);
    } catch {
      // ignore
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
      navigate(n.type === 'po_message' ? `/material-order/${n.quote_id}` : `/quote/${n.quote_id}`);
    }
  };

  const highPriorityUnreadCount = unread.filter(n => isHighPriority(n.type)).length;

  return (
    <>
      <button
        ref={buttonRef}
        onClick={handleOpen}
        className="relative p-2 rounded-lg text-sidebar-foreground/60 hover:text-sidebar-foreground hover:bg-sidebar-accent transition-all"
        title="Notifications"
      >
        <Bell className="w-5 h-5" />
        {unread.length > 0 && (
          <span className={`absolute top-1 right-1 min-w-2 h-2 px-1 rounded-full flex items-center justify-center text-[8px] font-bold text-white ${highPriorityUnreadCount > 0 ? 'bg-red-500' : 'bg-amber-500'}`} />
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
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-semibold text-gray-900">Notifications</span>
              {highPriorityUnreadCount > 0 && (
                <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-red-600">
                  <Pin className="w-3 h-3" /> {highPriorityUnreadCount} urgent
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={toggleSound}
                title={soundEnabled ? 'Mute chime' : 'Enable chime'}
                className="p-1 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-100"
              >
                {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              </button>
              {pushPermission !== 'granted' && (
                <button
                  onClick={requestPushPermission}
                  title="Enable desktop alerts when tab isn't focused"
                  className="p-1 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-100"
                >
                  <BellRing className="w-3.5 h-3.5" />
                </button>
              )}
              {notifications.length > 0 ? (
                <button
                  onClick={handleClear}
                  className="text-xs text-red-600 hover:text-red-700 hover:underline font-medium ml-1"
                >
                  Clear all
                </button>
              ) : (
                unread.length === 0 && (
                  <span className="text-xs text-gray-400">All caught up</span>
                )
              )}
            </div>
          </div>

          <div className="flex border-b border-gray-100 bg-gray-50">
            {[
              { key: 'all', label: 'All' },
              { key: 'mentions', label: 'Mentions' },
              { key: 'comments', label: 'Comments' },
              { key: 'alerts', label: 'Alerts' },
            ].map(t => {
              const active = filter === t.key;
              const count = t.key === 'mentions'
                ? notifications.filter(n => n.type === 'mention' && !n.read).length
                : t.key === 'comments'
                ? notifications.filter(n => n.type === 'comment' && !n.read).length
                : t.key === 'alerts'
                ? notifications.filter(n => n.type !== 'mention' && n.type !== 'comment' && !n.read).length
                : unread.length;
              return (
                <button
                  key={t.key}
                  onClick={() => setFilter(t.key)}
                  className={`flex-1 px-3 py-2 text-xs font-medium border-b-2 transition-colors ${active ? 'border-primary text-primary' : 'border-transparent text-gray-500 hover:text-gray-800'}`}
                >
                  {t.label}{count > 0 && <span className="ml-1 text-[10px]">({count})</span>}
                </button>
              );
            })}
          </div>

          <div className="max-h-72 overflow-y-auto bg-white">
            {filtered.length === 0 ? (
              <div className="px-4 py-6 text-center text-sm text-gray-400">
                {filter === 'mentions' ? 'No mentions yet' : filter === 'comments' ? 'No new comments' : filter === 'alerts' ? 'No alerts' : 'No notifications yet'}
              </div>
            ) : (
              filtered.map(n => {
                const urgent = isHighPriority(n.type) && !n.read;
                return (
                  <button
                    key={n.id}
                    onClick={() => handleClick(n)}
                    className={`w-full text-left px-4 py-3 border-b border-gray-100 hover:bg-gray-50 transition-colors relative ${!n.read ? 'bg-gray-50' : 'bg-white'} ${urgent ? 'border-l-4 border-l-red-500' : 'border-l-4 border-l-transparent'}`}
                  >
                    <div className="flex items-start gap-2">
                      <span className={`text-xs font-medium px-1.5 py-0.5 rounded shrink-0 mt-0.5 ${typeStyles[n.type] || 'bg-gray-100 text-gray-600'}`}>
                        {typeLabel[n.type] || n.type}
                      </span>
                      {urgent && <Pin className="w-3 h-3 text-red-500 shrink-0 mt-1" />}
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
                );
              })
            )}
          </div>

          <button onClick={() => { setOpen(false); navigate('/mentions'); }} className="block w-full px-4 py-2.5 text-center text-xs font-medium text-primary border-t border-gray-100 hover:bg-primary/5 transition-colors">
            View all mentions
          </button>
        </div>,
        document.body
      )}
    </>
  );
}