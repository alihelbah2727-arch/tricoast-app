// New UI: a dashboard section that folds away to its heading, so the sections a person
// does not need can be collapsed and the ones below (for example Job Search) move up.
// Open or folded is remembered per section in this browser.
import React, { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

const key = (id) => `dashboard-section-open:${id}`;
const saved = (id) => { try { return localStorage.getItem(key(id)) !== 'no'; } catch { return true; } };

export function useSectionOpen(id) {
  const [open, setOpen] = useState(() => saved(id));
  const toggle = () => setOpen((o) => { try { localStorage.setItem(key(id), o ? 'no' : 'yes'); } catch { /* not remembered */ } return !o; });
  return [open, toggle];
}

/** The clickable heading: an arrow and the section title. */
export function SectionToggle({ open, onClick, title }) {
  return (
    <button type="button" onClick={onClick} aria-expanded={open} title={open ? 'Collapse this section' : 'Expand this section'} className="-ml-1 flex items-center gap-1.5 rounded px-1 py-0.5 text-[13px] font-bold uppercase tracking-wide text-[#17243a] hover:bg-[#17243a]/10">
      {open ? <ChevronDown className="h-4 w-4 text-[#d95c2b]" /> : <ChevronRight className="h-4 w-4 text-[#d95c2b]" />}
      <h2>{title}</h2>
    </button>
  );
}

// `open` / `onToggle` can be passed in when the page itself holds the state (one heading that
// folds more than its own content); otherwise the section remembers its own.
export default function DashSection({ id, title, summary, children, open: openProp, onToggle }) {
  const [ownOpen, ownToggle] = useSectionOpen(id);
  const open = onToggle ? openProp : ownOpen;
  const toggle = onToggle || ownToggle;
  return (
    <section>
      <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${open ? 'mb-2' : ''}`}>
        <SectionToggle open={open} onClick={toggle} title={title} />
        {!open && summary ? <span className="text-[12px] text-[#5b6577]">{summary}</span> : null}
      </div>
      {open && children}
    </section>
  );
}
