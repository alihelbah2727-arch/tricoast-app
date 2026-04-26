import React, { useState, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Folder, File, ExternalLink, Download, ChevronRight, Home, Search, RefreshCw } from 'lucide-react';
import { format } from 'date-fns';

function formatSize(bytes) {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function SharePoint() {
  const [folderPath, setFolderPath] = useState('');
  const [breadcrumbs, setBreadcrumbs] = useState([]);
  const [search, setSearch] = useState('');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['sharepoint-files', folderPath],
    queryFn: () => base44.functions.invoke('getSharePointFiles', { folderPath }).then(r => r.data),
  });

  const navigateToFolder = useCallback((name) => {
    const newPath = folderPath ? `${folderPath}/${name}` : name;
    setBreadcrumbs(prev => [...prev, { name, path: newPath }]);
    setFolderPath(newPath);
    setSearch('');
  }, [folderPath]);

  const navigateToBreadcrumb = useCallback((index) => {
    if (index === -1) {
      setFolderPath('');
      setBreadcrumbs([]);
    } else {
      const crumb = breadcrumbs[index];
      setFolderPath(crumb.path);
      setBreadcrumbs(prev => prev.slice(0, index + 1));
    }
    setSearch('');
  }, [breadcrumbs]);

  const files = data?.files || [];
  const filtered = search
    ? files.filter(f => f.name.toLowerCase().includes(search.toLowerCase()))
    : files;

  const folders = filtered.filter(f => f.isFolder);
  const documents = filtered.filter(f => !f.isFolder);

  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <div className="p-2.5 rounded-xl bg-blue-500/10">
          <svg className="w-5 h-5 text-blue-600" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12.5 2C9.46 2 6.96 4.08 6.38 6.89 5.14 7.28 4 8.2 4 9.5 4 11.43 5.57 13 7.5 13H18c1.66 0 3-1.34 3-3 0-1.54-1.16-2.79-2.66-2.97C17.74 4.78 15.34 2 12.5 2zm0 2c2.07 0 3.79 1.58 3.96 3.63l.09.99.99.1C17.62 8.85 18 9.15 18 9.5c0 .28-.22.5-.5.5H7.5C6.67 10 6 9.33 6 8.5c0-.61.41-1.14 1-.3l.53.17.17-.55C8.08 5.83 10.1 4 12.5 4z" />
          </svg>
        </div>
        <div>
          <h1 className="text-2xl font-bold">SharePoint Files</h1>
          {data?.siteName && (
            <p className="text-sm text-muted-foreground">{data.siteName} — {data.driveName}</p>
          )}
        </div>
        <Button variant="ghost" size="icon" onClick={() => refetch()} className="ml-auto">
          <RefreshCw className="w-4 h-4" />
        </Button>
      </div>

      {/* Breadcrumb & Search */}
      <Card className="p-4 mb-4 flex flex-col sm:flex-row gap-3 items-start sm:items-center">
        <div className="flex items-center gap-1 flex-wrap flex-1 text-sm">
          <button
            onClick={() => navigateToBreadcrumb(-1)}
            className="flex items-center gap-1 text-muted-foreground hover:text-foreground transition-colors"
          >
            <Home className="w-3.5 h-3.5" /> Root
          </button>
          {breadcrumbs.map((crumb, i) => (
            <React.Fragment key={i}>
              <ChevronRight className="w-3 h-3 text-muted-foreground" />
              <button
                onClick={() => navigateToBreadcrumb(i)}
                className={`hover:text-foreground transition-colors ${
                  i === breadcrumbs.length - 1 ? 'font-semibold text-foreground' : 'text-muted-foreground'
                }`}
              >
                {crumb.name}
              </button>
            </React.Fragment>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
          <Input
            placeholder="Search files..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-8 h-8 text-sm"
          />
        </div>
      </Card>

      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : error ? (
        <Card className="p-8 text-center text-destructive">
          Failed to load SharePoint files. Please try again.
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center text-muted-foreground">
          No files found in this location.
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Name</th>
                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3 hidden sm:table-cell">Modified</th>
                <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3 hidden md:table-cell">Size</th>
                <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {folders.map(item => (
                <tr
                  key={item.id}
                  className="border-b last:border-0 hover:bg-muted/30 transition-colors cursor-pointer"
                  onClick={() => navigateToFolder(item.name)}
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <Folder className="w-4 h-4 text-amber-500 shrink-0" />
                      <span className="text-sm font-medium">{item.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-sm text-muted-foreground hidden sm:table-cell">
                    {item.lastModified ? format(new Date(item.lastModified), 'MMM d, yyyy') : '—'}
                  </td>
                  <td className="px-4 py-3 text-sm text-muted-foreground text-right hidden md:table-cell">—</td>
                  <td className="px-4 py-3 text-right">
                    <ChevronRight className="w-4 h-4 text-muted-foreground ml-auto" />
                  </td>
                </tr>
              ))}
              {documents.map(item => (
                <tr key={item.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <File className="w-4 h-4 text-blue-500 shrink-0" />
                      <span className="text-sm">{item.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-sm text-muted-foreground hidden sm:table-cell">
                    {item.lastModified ? format(new Date(item.lastModified), 'MMM d, yyyy') : '—'}
                  </td>
                  <td className="px-4 py-3 text-sm text-muted-foreground text-right hidden md:table-cell">
                    {formatSize(item.size)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex gap-1 justify-end">
                      {item.downloadUrl && (
                        <a href={item.downloadUrl} download={item.name} target="_blank" rel="noreferrer">
                          <Button size="sm" variant="ghost" className="h-7 w-7 p-0">
                            <Download className="w-3.5 h-3.5" />
                          </Button>
                        </a>
                      )}
                      <a href={item.webUrl} target="_blank" rel="noreferrer">
                        <Button size="sm" variant="ghost" className="h-7 w-7 p-0">
                          <ExternalLink className="w-3.5 h-3.5" />
                        </Button>
                      </a>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}