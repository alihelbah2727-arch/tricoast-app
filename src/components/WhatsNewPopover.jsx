import React, { useState, useRef, useEffect } from 'react';
import { Sparkles, ExternalLink, Check } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { formatDistanceToNow } from 'date-fns';
import { toast } from 'sonner';

// Navbar "What's New" indicator. Hover (desktop) or tap (mobile) reveals a
// popover of recently published feature announcements. The orange badge counts
// active features published after the user's last_seen_whats_new_at; dismissing
// stamps that timestamp on the profile so the badge clears until a newer ship.
export default function WhatsNewPopover() {
  const [open, setOpen] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [dropdownPos, setDropdownPos] = useState({ top: 0, left: 0 });
  const [lastSeen, setLastSeen] = useState(null);
  const [userRole, setUserRole] = useState(null);
  const [marking, setMarking] = useState(false);
  const buttonRef = useRef(null);
  const dropdownRef = useRef(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  useEffect(() => {
    base44.auth.me()
      .then(u => {
        setLastSeen(u?.last_seen_whats_new_at || null);
        setUserRole(u?.role || null);
      })
      .catch(() => {});
  }, []);

  const { data: features = [] } = useQuery({
    queryKey: ['whats-new-features'],
    queryFn: () => base44.entities.WhatsNewFeature.filter({ is_active: true }, '-published_at', 50),
  });

  const visibleToUser = features.filter(f => !f.visible_roles || f.visible_roles.length === 0 || (userRole && f.visible_roles.includes(userRole)));
  const unseen = visibleToUser.filter(f => !lastSeen || new Date(f.published_at) > new Date(lastSeen));
  const badge = unseen.length;
  const showDropdown = open || hovering;

  useEffect(() => {
    if (!showDropdown) return;
    if (buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      const dropdownWidth = 360;
      const dropdownHeight = 420;
      const spaceBelow = window.innerHeight - rect.bottom;
      const top = spaceBelow < dropdownHeight ? rect.top - dropdownHeight - 8 : rect.bottom + 8;
      const left = Math.min(rect.right - dropdownWidth, window.innerWidth - dropdownWidth - 8);
      setDropdownPos({ top, left: Math.max(8, left) });
    }
  }, [showDropdown]);

  useEffect(() => {
    if (!showDropdown) return;
    const handler = (e) => {
      if (buttonRef.current && buttonRef.current.contains(e.target)) return;
      if (dropdownRef.current && dropdownRef.current.contains(e.target)) return;
      setOpen(false);
      setHovering(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showDropdown]);

  const handleMarkAllSeen = async () => {
    setMarking(true);
    try {
      const now = new Date().toISOString();
      await base44.auth.updateMe({ last_seen_whats_new_at: now });
      setLastSeen(now);
      queryClient.invalidateQueries({ queryKey: ['whats-new-features'] });
      toast.success("You're all caught up");
      setOpen(false);
      setHovering(false);
    } catch {
      toast.error('Could not mark as seen');
    } finally {
      setMarking(false);
    }
  };

  const handleView = (f) => {
    setOpen(false);
    setHovering(false);
    if (f.link_route) navigate(f.link_route);
  };

  return (
    <div
      className="relative"
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
    >
      <button
        ref={buttonRef}
        onClick={() => setOpen(o => !o)}
        className="relative p-2 rounded-lg text-sidebar-foreground/60 hover:text-sidebar-foreground hover:bg-sidebar-accent transition-all"
        title="What's New"
        aria-label="What's New"
      >
        <Sparkles className="w-5 h-5" />
        {badge > 0 && (
          <span className="absolute top-0.5 right-0.5 min-w-4 h-4 px-1 rounded-full flex items-center justify-center text-[9px] font-bold text-white bg-primary">
            {badge > 9 ? '9+' : badge}
          </span>
        )}
      </button>

      {showDropdown && createPortal(
        <div
          ref={dropdownRef}
          style={{ position: 'fixed', top: dropdownPos.top, left: dropdownPos.left, zIndex: 99999, width: 360 }}
          className="bg-white border border-gray-200 rounded-xl shadow-2xl overflow-hidden"
          onMouseEnter={() => setHovering(true)}
          onMouseLeave={() => setHovering(false)}
        >
          <div className="px-4 py-3 border-b border-gray-100 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-primary" />
            <span className="text-sm font-semibold text-gray-900">What's New</span>
            {badge > 0 && (
              <span className="ml-auto text-[10px] font-bold uppercase tracking-wide text-primary bg-primary/10 px-1.5 py-0.5 rounded">
                {badge} new
              </span>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto bg-white">
            {visibleToUser.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-gray-400">
                No new features to show
              </div>
            ) : (
              visibleToUser.map(f => {
                const isUnseen = !lastSeen || new Date(f.published_at) > new Date(lastSeen);
                return (
                  <div key={f.id} className={`px-4 py-3 border-b border-gray-100 ${isUnseen ? 'bg-primary/5' : 'bg-white'}`}>
                    <div className="flex items-start gap-2">
                      {isUnseen && <span className="w-2 h-2 bg-primary rounded-full shrink-0 mt-1.5" />}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-gray-900 leading-snug">{f.title}</p>
                        {f.description && <p className="text-xs text-gray-500 mt-1 leading-snug">{f.description}</p>}
                        <p className="text-[11px] text-gray-400 mt-1.5">
                          {f.published_at ? formatDistanceToNow(new Date(f.published_at), { addSuffix: true }) : ''}
                        </p>
                        {f.link_route && (
                          <button onClick={() => handleView(f)} className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                            View <ExternalLink className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {badge > 0 && (
            <button
              onClick={handleMarkAllSeen}
              disabled={marking}
              className="w-full px-4 py-2.5 flex items-center justify-center gap-1.5 text-xs font-medium text-primary border-t border-gray-100 hover:bg-primary/5 transition-colors disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              {marking ? 'Marking...' : 'Got it — mark all as seen'}
            </button>
          )}
        </div>,
        document.body
      )}
    </div>
  );
}