import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Plus, FileText, Pencil, Trash2, Upload, ExternalLink, Search, BookOpen } from "lucide-react";
import { collectAllPages } from "@/lib/kpiPaging";

const CATEGORIES = ["NDA", "Backcheck", "IT & OS Training", "Business Cards", "Welcome Letter", "Compliance", "Other"];

const CATEGORY_COLORS = {
  "NDA": "bg-purple-50 text-purple-700 border-purple-200",
  "Backcheck": "bg-blue-50 text-blue-700 border-blue-200",
  "IT & OS Training": "bg-teal-50 text-teal-700 border-teal-200",
  "Business Cards": "bg-amber-50 text-amber-700 border-amber-200",
  "Welcome Letter": "bg-emerald-50 text-emerald-700 border-emerald-200",
  "Compliance": "bg-red-50 text-red-700 border-red-200",
  "Other": "bg-slate-100 text-slate-700 border-slate-200",
};

const EMPTY = {
  title: "",
  category: "",
  description: "",
  content: "",
  file_url: "",
  file_name: "",
  instructions: "",
  is_active: true,
};

export default function DocumentTemplates() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [filterCategory, setFilterCategory] = useState("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [uploading, setUploading] = useState(false);

  // The page groups and counts every template, so the read is walked page by
  // page with the cursor instead of stopping at the first page.
  const { data: templates = [], isLoading } = useQuery({
    queryKey: ["DocumentTemplate"],
    queryFn: () => collectAllPages((cursor, pageSize) => base44.entities.DocumentTemplate.list({
      sort: "-created_date",
      limit: pageSize,
      ...(cursor ? { cursor } : {}),
    })).then((result) => result.items),
  });

  const saveMutation = useMutation({
    mutationFn: async (data) => {
      if (editing?.id) {
        return base44.entities.DocumentTemplate.update(editing.id, data);
      }
      return base44.entities.DocumentTemplate.create(data);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["DocumentTemplate"] });
      setDialogOpen(false);
      setEditing(null);
      setForm(EMPTY);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.DocumentTemplate.delete(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["DocumentTemplate"] }),
  });

  const handleOpen = (template = null) => {
    setEditing(template);
    setForm(template ? { ...template } : EMPTY);
    setDialogOpen(true);
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setUploading(true);
    const { file_url } = await base44.integrations.Core.UploadFile({ file });
    setForm((f) => ({ ...f, file_url, file_name: file.name }));
    setUploading(false);
  };

  const filtered = templates.filter((t) => {
    const matchSearch =
      !search ||
      t.title?.toLowerCase().includes(search.toLowerCase()) ||
      t.description?.toLowerCase().includes(search.toLowerCase());
    const matchCat = filterCategory === "all" || t.category === filterCategory;
    return matchSearch && matchCat;
  });

  const grouped = CATEGORIES.reduce((acc, cat) => {
    const items = filtered.filter((t) => t.category === cat && t.is_active !== false);
    if (items.length) acc[cat] = items;
    return acc;
  }, {});

  return (
    <div className="w-full">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-primary/10 rounded-lg">
            <BookOpen className="w-6 h-6 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Document Templates</h1>
            <p className="text-sm text-muted-foreground">Onboarding documents, NDAs, training materials and more</p>
          </div>
        </div>
        <Button onClick={() => handleOpen()}>
          <Plus className="w-4 h-4" />
          New Template
        </Button>
      </div>

      {/* Filters */}
      <div className="flex gap-3 mb-6 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search templates..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={filterCategory} onValueChange={setFilterCategory}>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="All Categories" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Categories</SelectItem>
            {CATEGORIES.map((c) => (
              <SelectItem key={c} value={c}>{c}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        {CATEGORIES.slice(0, 4).map((cat) => {
          const count = templates.filter((t) => t.category === cat).length;
          return (
            <Card key={cat} className="cursor-pointer hover:shadow-md transition-shadow" onClick={() => setFilterCategory(cat === filterCategory ? "all" : cat)}>
              <CardContent className="p-4">
                <div className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium border mb-2 ${CATEGORY_COLORS[cat]}`}>{cat}</div>
                <p className="text-2xl font-bold">{count}</p>
                <p className="text-xs text-muted-foreground">template{count !== 1 ? "s" : ""}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Templates grouped by category */}
      {isLoading ? (
        <p className="text-muted-foreground text-sm">Loading templates...</p>
      ) : Object.keys(grouped).length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <FileText className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p className="font-medium">No templates found</p>
          <p className="text-sm">Create your first document template to get started.</p>
        </div>
      ) : (
        <div className="space-y-8">
          {Object.entries(grouped).map(([category, items]) => (
            <div key={category}>
              <div className="flex items-center gap-2 mb-3">
                <span className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${CATEGORY_COLORS[category]}`}>{category}</span>
                <span className="text-xs text-muted-foreground">{items.length} template{items.length !== 1 ? "s" : ""}</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {items.map((t) => (
                  <Card key={t.id} className="group hover:shadow-md transition-shadow">
                    <CardHeader className="pb-2">
                      <div className="flex items-start justify-between gap-2">
                        <CardTitle className="text-sm font-semibold leading-snug">{t.title}</CardTitle>
                        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleOpen(t)}>
                            <Pencil className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-destructive hover:text-destructive"
                            onClick={() => { if (confirm("Delete this template?")) deleteMutation.mutate(t.id); }}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="pt-0 space-y-2">
                      {t.description && <p className="text-xs text-muted-foreground line-clamp-2">{t.description}</p>}
                      {t.instructions && (
                        <div className="bg-amber-50 border border-amber-200 rounded p-2">
                          <p className="text-xs text-amber-700 font-medium mb-0.5">Instructions</p>
                          <p className="text-xs text-amber-600 line-clamp-2">{t.instructions}</p>
                        </div>
                      )}
                      {t.file_url && (
                        <a
                          href={t.file_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1.5 text-xs text-primary hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                          {t.file_name || "View Document"}
                        </a>
                      )}
                      {t.content && (
                        <p className="text-xs text-muted-foreground italic line-clamp-2 border-t pt-2">
                          {t.content.replace(/<[^>]+>/g, "").substring(0, 100)}...
                        </p>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Template" : "New Document Template"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5 col-span-2">
                <Label>Title *</Label>
                <Input
                  placeholder="e.g. Subcontractor NDA Agreement"
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Category *</Label>
                <Select value={form.category} onValueChange={(v) => setForm((f) => ({ ...f, category: v }))}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select category" />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 flex items-end gap-3">
                <div className="flex items-center gap-2">
                  <Switch
                    checked={form.is_active !== false}
                    onCheckedChange={(v) => setForm((f) => ({ ...f, is_active: v }))}
                  />
                  <Label className="cursor-pointer">Active</Label>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Description</Label>
              <Input
                placeholder="Brief description of this template's purpose"
                value={form.description || ""}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Admin Instructions</Label>
              <Textarea
                placeholder="Internal notes on how to use this template (e.g. 'Fill in contractor name on page 2 before sending')"
                value={form.instructions || ""}
                onChange={(e) => setForm((f) => ({ ...f, instructions: e.target.value }))}
                rows={3}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Email Body / Content</Label>
              <Textarea
                placeholder="Paste or type the email/document body content here..."
                value={form.content || ""}
                onChange={(e) => setForm((f) => ({ ...f, content: e.target.value }))}
                rows={5}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Attach Document File (PDF, DOCX, etc.)</Label>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 cursor-pointer border border-dashed border-border rounded-md px-4 py-2 hover:bg-muted/50 transition-colors text-sm text-muted-foreground">
                  <Upload className="w-4 h-4" />
                  {uploading ? "Uploading..." : form.file_name || "Choose file"}
                  <input type="file" className="hidden" onChange={handleFileUpload} disabled={uploading} />
                </label>
                {form.file_url && (
                  <a href={form.file_url} target="_blank" rel="noopener noreferrer" className="text-xs text-primary hover:underline flex items-center gap-1">
                    <ExternalLink className="w-3 h-3" /> View
                  </a>
                )}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button
              onClick={() => saveMutation.mutate(form)}
              disabled={!form.title || !form.category || saveMutation.isPending}
            >
              {saveMutation.isPending ? "Saving..." : editing ? "Save Changes" : "Create Template"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}