import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight } from 'lucide-react';

const pad = (n) => String(n).padStart(2, '0');

/**
 * Hour-by-hour timeline for the Master Calendar day view. Only the hours inside
 * the weekday's visible range are drawn; events that fall outside it are counted
 * and can be revealed, and date-level items sit in an "All day" strip on top.
 *
 * Time is resolved by the caller through `timeOf(event)`, so this component only
 * lays events out.
 */
export default function DayTimeline({
  events = [],
  spans = [],
  startMin,
  endMin,
  timeOf,
  styleOf,
  isClickable,
  onEventClick,
  isDraggable,
  onDragStart,
}) {
  const [showOutside, setShowOutside] = useState(false);

  const rangeStart = startMin ?? 8 * 60;
  const rangeEnd = endMin ?? 18 * 60;
  const firstHour = Math.floor(rangeStart / 60);
  const lastHour = Math.max(firstHour + 1, Math.ceil(rangeEnd / 60));

  const timed = [];
  const allDay = [];
  const outside = [];

  events.forEach((ev) => {
    const t = timeOf(ev);
    if (!t || t.startMin == null) { allDay.push({ ev, timeLabel: t?.label || '' }); return; }
    const s = t.startMin;
    const e = t.endMin != null && t.endMin > s ? t.endMin : s + 30;
    if (e <= rangeStart || s >= rangeEnd) { outside.push({ ev, t }); return; }
    timed.push({ ev, t, s });
  });

  const hours = [];
  for (let h = firstHour; h < lastHour; h++) hours.push(h);
  const byHour = new Map(hours.map((h) => [h, []]));
  timed.forEach((item) => {
    const h = Math.min(lastHour - 1, Math.max(firstHour, Math.floor(item.s / 60)));
    byHour.get(h).push(item);
  });
  byHour.forEach((list) => list.sort((a, b) => a.s - b.s));

  const chip = (ev, { timeLabel = '', label, dragPayload } = {}) => {
    const cfg = styleOf(ev);
    const clickable = isClickable?.(ev);
    const draggable = isDraggable?.(ev);
    const body = (
      <div
        draggable={draggable}
        onDragStart={draggable ? (e) => onDragStart?.(dragPayload || ev, e) : undefined}
        className={`flex items-center gap-1.5 text-[11px] leading-tight px-2 py-1 rounded border border-transparent ${cfg.chip} ${
          draggable ? 'cursor-grab active:cursor-grabbing' : ''
        } ${clickable ? 'cursor-pointer' : ''}`}
        title={ev.title}
      >
        <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot} shrink-0`} />
        {timeLabel && <span className="tabular-nums opacity-80 shrink-0">{timeLabel}</span>}
        <span className="truncate">{label ?? ev.title.replace(/^[^—]+—\s*/, '')}</span>
      </div>
    );
    if (clickable) {
      return (
        <button type="button" onClick={(e) => { e.stopPropagation(); onEventClick?.(ev); }} className="text-left w-full">
          {body}
        </button>
      );
    }
    if (ev.link) return <Link to={ev.link}>{body}</Link>;
    return body;
  };

  const spanChip = (sp) => chip(sp, {
    label: `${sp.type === 'gantt_task' ? sp.title : sp.title.replace(/^[^—]+—\s*/, '')}${sp.days > 1 ? ` · ${sp.days}d` : ''}`,
    dragPayload: {
      date: sp.start, type: sp.type, title: sp.title, subtitle: sp.subtitle,
      link: sp.link, meta: sp.meta, filter: sp.filter,
    },
  });

  const hasAllDay = allDay.length > 0 || spans.length > 0;

  return (
    <div>
      {hasAllDay && (
        <div className="mb-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-1">All day</p>
          <div className="flex flex-wrap gap-1">
            {spans.map((sp, i) => <React.Fragment key={'sp' + i}>{spanChip(sp)}</React.Fragment>)}
            {allDay.map(({ ev, timeLabel }, i) => (
              <React.Fragment key={'ad' + i}>{chip(ev, { timeLabel })}</React.Fragment>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-md border border-border overflow-hidden">
        {hours.map((h) => (
          <div key={h} className="flex gap-2 border-t border-border/60 first:border-t-0">
            <div className="w-14 shrink-0 py-1.5 pl-2 text-[11px] tabular-nums text-muted-foreground">
              {pad(h)}:00
            </div>
            <div className="flex-1 min-w-0 py-1.5 pr-2 flex flex-col gap-1 min-h-[42px]">
              {byHour.get(h).map(({ ev, t }, i) => (
                <React.Fragment key={i}>{chip(ev, { timeLabel: t.label })}</React.Fragment>
              ))}
            </div>
          </div>
        ))}
      </div>

      {outside.length > 0 && (
        <div className="mt-2">
          <button
            type="button"
            onClick={() => setShowOutside((s) => !s)}
            className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
          >
            {showOutside ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            {outside.length} event{outside.length === 1 ? '' : 's'} outside {pad(firstHour)}:00–{pad(lastHour)}:00
          </button>
          {showOutside && (
            <div className="flex flex-wrap gap-1 mt-1.5">
              {outside.map(({ ev, t }, i) => (
                <React.Fragment key={i}>{chip(ev, { timeLabel: t.label })}</React.Fragment>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}