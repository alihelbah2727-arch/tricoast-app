import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';

/**
 * One reporting category: the category's heading plus every report it holds,
 * each linking straight to the screen that owns it.
 */
export default function ReportingCategorySection({ category }) {
  const Icon = category.icon;

  return (
    <section className="rounded-2xl border bg-card shadow-sm overflow-hidden flex flex-col">
      <div className="flex items-start gap-3 px-5 pt-5 pb-4 border-b bg-muted/30">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold leading-tight">{category.title}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground leading-snug">{category.description}</p>
        </div>
        <span className="ml-auto shrink-0 rounded-full bg-background px-2 py-0.5 text-[11px] font-medium text-muted-foreground ring-1 ring-border">
          {category.entries.length}
        </span>
      </div>

      <ul className="divide-y">
        {category.entries.map(entry => (
          <li key={`${category.key}-${entry.path}-${entry.label}`}>
            <Link
              to={entry.path}
              className="group flex items-center gap-3 px-5 py-3 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:bg-muted/40"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium group-hover:text-primary transition-colors">
                  {entry.label}
                </span>
                <span className="mt-0.5 block text-xs text-muted-foreground leading-snug">{entry.description}</span>
              </span>
              <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground/50 transition-all group-hover:text-primary group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}