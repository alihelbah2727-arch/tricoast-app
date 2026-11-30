import React, { useState, useRef, useEffect } from 'react';
import { cn } from '@/lib/utils';
import { formatPersonName } from '@/lib/displayName';

/**
 * A textarea that detects @mentions and shows an autocomplete dropdown.
 * Props:
 *   value, onChange, onKeyDown, placeholder, className
 *   users: [{ email, full_name }]
 *   onMentionsChange: (emails: string[]) => void
 */
export default function MentionTextarea({ value, onChange, onKeyDown, placeholder, className, users = [], onMentionsChange }) {
  const [showDropdown, setShowDropdown] = useState(false);
  const [query, setQuery] = useState('');
  const [dropdownIndex, setDropdownIndex] = useState(0);
  const textareaRef = useRef(null);
  const dropdownRef = useRef(null);

  // Extract @mention query from current cursor position
  const getMentionQuery = (text, cursorPos) => {
    const before = text.slice(0, cursorPos);
    const match = before.match(/@(\w*)$/);
    return match ? match[1] : null;
  };

  const filteredUsers = query !== null
    ? users.filter(u =>
        u.full_name?.toLowerCase().includes(query.toLowerCase()) ||
        u.email?.toLowerCase().includes(query.toLowerCase())
      ).slice(0, 6)
    : [];

  const handleChange = (e) => {
    const newVal = e.target.value;
    onChange(e);
    const cursor = e.target.selectionStart;
    const q = getMentionQuery(newVal, cursor);
    if (q !== null) {
      setQuery(q);
      setShowDropdown(true);
      setDropdownIndex(0);
    } else {
      setShowDropdown(false);
      setQuery('');
    }
    // Update mentioned emails
    const mentioned = extractMentionedEmails(newVal, users);
    onMentionsChange?.(mentioned);
  };

  const extractMentionedEmails = (text, users) => {
    const matches = text.match(/@(\S+)/g) || [];
    const emails = [];
    for (const match of matches) {
      const name = match.slice(1).toLowerCase();
      const user = users.find(u =>
        u.full_name?.toLowerCase().replace(/\s+/g, '') === name ||
        u.email?.toLowerCase().split('@')[0] === name
      );
      if (user && !emails.includes(user.email)) emails.push(user.email);
    }
    return emails;
  };

  const insertMention = (user) => {
    const textarea = textareaRef.current;
    const cursor = textarea.selectionStart;
    const before = value.slice(0, cursor);
    const after = value.slice(cursor);
    // Insert a token that extractMentionedEmails can match back to this user:
    // the full name with whitespace removed, or the email local part as a fallback.
    const token = user.full_name ? user.full_name.replace(/\s+/g, '') : user.email.split('@')[0];
    const replaced = before.replace(/@(\w*)$/, `@${token} `);
    const newVal = replaced + after;

    // Fire synthetic change
    const syntheticEvent = { target: { value: newVal } };
    onChange(syntheticEvent);

    // Update mentions
    const mentioned = extractMentionedEmails(newVal, users);
    // Add the user we just inserted if not already included
    if (!mentioned.includes(user.email)) mentioned.push(user.email);
    onMentionsChange?.(mentioned);

    setShowDropdown(false);
    setQuery('');
    // Restore focus
    setTimeout(() => {
      textarea.focus();
      const newCursor = replaced.length;
      textarea.setSelectionRange(newCursor, newCursor);
    }, 0);
  };

  const handleKeyDown = (e) => {
    if (showDropdown && filteredUsers.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setDropdownIndex(i => Math.min(i + 1, filteredUsers.length - 1));
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setDropdownIndex(i => Math.max(i - 1, 0));
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        insertMention(filteredUsers[dropdownIndex]);
        return;
      }
      if (e.key === 'Escape') {
        setShowDropdown(false);
        return;
      }
    }
    onKeyDown?.(e);
  };

  // Close dropdown on outside click
  useEffect(() => {
    const handler = (e) => {
      if (!dropdownRef.current?.contains(e.target) && e.target !== textareaRef.current) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  return (
    <div className="relative flex-1">
      <textarea
        ref={textareaRef}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        className={cn(
          "flex min-h-[60px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm resize-none",
          className
        )}
      />
      {showDropdown && filteredUsers.length > 0 && (
        <div
          ref={dropdownRef}
          className="absolute bottom-full mb-1 left-0 z-50 w-64 bg-popover border border-border rounded-lg shadow-lg overflow-hidden"
        >
          {filteredUsers.map((user, idx) => (
            <button
              key={user.email}
              type="button"
              onMouseDown={(e) => { e.preventDefault(); insertMention(user); }}
              className={cn(
                "w-full text-left px-3 py-2 text-sm flex items-center gap-2 hover:bg-accent transition-colors",
                idx === dropdownIndex && "bg-accent"
              )}
            >
              <div className="w-7 h-7 rounded-full bg-secondary flex items-center justify-center text-xs font-bold text-secondary-foreground shrink-0">
                {(user.full_name || user.email)[0].toUpperCase()}
              </div>
              <div className="overflow-hidden">
                <div className="font-medium truncate">{formatPersonName(user.full_name) || user.email}</div>
                <div className="text-xs text-muted-foreground truncate">{user.email}</div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}