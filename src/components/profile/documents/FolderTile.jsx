import React from 'react';
import { Folder, Pencil, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function FolderTile({ folder, documentCount, subfolderCount, canManage, onOpen, onRename, onDelete }) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(); } }}
      className="group flex items-center gap-3 rounded-lg border border-border bg-card p-3 text-left transition-colors hover:border-primary/40 hover:bg-muted/40 cursor-pointer"
    >
      <div className="p-2 rounded-lg bg-amber-100 shrink-0">
        <Folder className="w-4 h-4 text-amber-600" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium truncate">{folder.name}</p>
        <p className="text-[11px] text-muted-foreground">
          {documentCount} document{documentCount === 1 ? '' : 's'}
          {subfolderCount > 0 ? ` · ${subfolderCount} subfolder${subfolderCount === 1 ? '' : 's'}` : ''}
        </p>
      </div>
      {canManage && (
        <div className="flex items-center gap-1 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          <Button
            variant="ghost"
            size="sm"
            className="h-7 w-7 p-0 text-muted-foreground"
            title="Rename folder"
            onClick={(e) => { e.stopPropagation(); onRename(); }}
          >
            <Pencil className="w-3.5 h-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
            title="Delete folder"
            onClick={(e) => { e.stopPropagation(); onDelete(); }}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}
    </div>
  );
}