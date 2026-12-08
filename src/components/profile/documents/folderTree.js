// Helpers for the nested consultant document library. A folder belongs to a
// parent folder through parent_id; an empty parent_id is a top-level folder.

export function childFolders(folders, parentId) {
  const parent = parentId || '';
  return folders
    .filter((f) => (f.parent_id || '') === parent)
    .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
}

// Folders from the top level down to (and including) the given folder.
export function folderPath(folders, folderId) {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const path = [];
  const seen = new Set();
  let current = byId.get(folderId);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    path.unshift(current);
    current = byId.get(current.parent_id || '');
  }
  return path;
}

// The given folder plus every folder nested inside it.
export function subtreeFolderIds(folders, folderId) {
  const ids = [folderId || ''];
  const queue = [folderId || ''];
  while (queue.length > 0) {
    const parent = queue.shift();
    folders.forEach((f) => {
      if ((f.parent_id || '') === parent && !ids.includes(f.id)) {
        ids.push(f.id);
        queue.push(f.id);
      }
    });
  }
  return ids;
}

// Documents and subfolders held anywhere inside a folder.
export function folderStats(folders, documents, folderId) {
  const ids = new Set(subtreeFolderIds(folders, folderId));
  return {
    documents: documents.filter((d) => ids.has(d.folder_id || '')).length,
    folders: Math.max(ids.size - 1, 0),
  };
}

// Every folder as a flat list with its nesting depth, for folder pickers.
export function folderOptions(folders, excludeId = null) {
  const out = [];
  const walk = (parentId, depth) => {
    childFolders(folders, parentId).forEach((f) => {
      if (f.id === excludeId) return;
      out.push({ id: f.id, name: f.name, depth });
      walk(f.id, depth + 1);
    });
  };
  walk('', 0);
  return out;
}