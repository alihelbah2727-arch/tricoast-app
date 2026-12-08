import React from 'react';
import { ChevronRight, FolderOpen } from 'lucide-react';

export default function FolderBreadcrumb({ path, onNavigate }) {
  return (
    <nav className="flex items-center gap-1 flex-wrap text-sm">
      <button
        type="button"
        onClick={() => onNavigate('')}
        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-muted ${path.length === 0 ? 'font-semibold' : 'text-muted-foreground'}`}
      >
        <FolderOpen className="w-3.5 h-3.5" />
        Library
      </button>
      {path.map((folder, index) => {
        const isLast = index === path.length - 1;
        return (
          <React.Fragment key={folder.id}>
            <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            {isLast ? (
              <span className="font-semibold truncate max-w-[220px]">{folder.name}</span>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate(folder.id)}
                className="rounded px-1.5 py-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground truncate max-w-[180px]"
              >
                {folder.name}
              </button>
            )}
          </React.Fragment>
        );
      })}
    </nav>
  );
}