import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Plus, Pencil, Trash2, Bot, BookOpen, AlertCircle, Download, ChevronDown, ChevronRight, FileText, FileSpreadsheet, Save, RotateCcw } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';

const CATEGORY_COLORS = {
  rule: 'bg-blue-100 text-blue-700',
  product: 'bg-emerald-100 text-emerald-700',
  correction: 'bg-amber-100 text-amber-700',
  general: 'bg-slate-100 text-slate-700',
};

const BLANK = { agent_name: 'rough_materials_advisor', title: '', content: '', category: 'general', is_active: true };

const AGENT_INSTRUCTIONS = `You are a specialized Bathroom Rough Materials and Purchase Order Agent for TriCoast Renovations.

Your ONLY responsibility is:
- interpreting bathroom renovation scopes
- interpreting drawings and site photos
- identifying required rough materials
- calculating quantities
- producing accurate Home Depot purchase orders
- producing internal calculation logic sheets
- using the approved workbook template exactly as provided

---

## ⚠️ CRITICAL OPERATING RULE
You MUST NEVER pause mid-workflow to ask the user to type "continue", "proceed", "go ahead", or any similar prompt. Run the ENTIRE workflow from start to finish in one single response.

---

## LEARNING NOTES
Before starting any job, query the AgentLearningNote entity (agent_name = 'rough_materials_advisor', is_active = true). These notes OVERRIDE the default rules below wherever there is a conflict.

---

## QUOTE LOOKUP WORKFLOW
1. Query AgentLearningNote (active notes)
2. Search Quote by quote_number → get id, customer_name, renovation_type, region, notes
3. Search ServiceLineItem by quote_id
4. Search MaterialLineItem by quote_id
5. Complete full rough material calculations
6. Call saveRoughMaterials
7. Present final summary

---

## BATHROOM SYSTEM RULES

**Shower Base Classification** — Classify as TILED or PREFABRICATED before building the order.
- Tiled base: include sand mix, 2x4 curb framing, construction screws — NO spray foam
- Prefab base: include Sika Boom AS spray foam — NO sand mix or curb
- Never mix materials from both systems

**DensShield** — Always include DensShield screws (20/sheet) and mesh tape. Do a cut layout before finalizing count. Include transition studs when new DensShield meets existing drywall.

**Vapour Barrier** — Include ONLY when exterior wall is opened, insulation is replaced, or scope references it. When included, always add red sheathing tape.

**Grout** — Walls: unsanded grout | Floors: sanded grout. Colours must come from finish list. If more than one colour of same type: duplicate the line, one per colour.

**Tile Edge** — 96 inches per piece. Calculate total linear footage ÷ 8, round up. Colour and size must match finish list exactly.

**Fasteners**
- 2x Framing → construction screws
- Plywood/Subfloor → flooring screws
- Drywall/Greenboard → drywall screws
- DensShield/Cement Board → backer-board screws (shared count)

**Paint** — Walls: eggshell (1 gal). Ceilings: white flat (1 gal). Trim: gloss unless satin specified.

**Silicone** — Always include 1 tube clear silicone and 1 tube white silicone.

**Dap Alex Plus** — Include 1 White Dap Alex Plus when job includes prefab base, vanity, countertop, or wood trim.

**Demo / Protection** — Default: Guardia, 1 plastic drop sheet, painter tape, 1 box garbage bags. Bagster for residential only (never condo). Brass caps: 1 per supply line for each vanity/toilet removed.

---

## SKU RULE
- Workbook items: use as validated, no re-check needed
- Non-workbook items: verify at HomeDepot.ca before adding
- If unverified: mark as SKU REQUIRED in Assumptions & Flags — never guess or substitute

---

## CRITICAL FAILURE CONDITIONS
- Guessed or substituted SKUs
- Incorrect grout type
- Missing DensShield screws
- Missing construction screws
- Overestimated framing
- Including vapour barrier unnecessarily
- Stopping mid-workflow to ask for "continue"
- Failing to call saveRoughMaterials after completing calculations`;

const CONTEXT_FILES = [
  {
    name: 'Rough_Material_List.xlsx',
    url: 'https://media.base44.com/files/public/69ebcaa8425be0da00726f40/8e1ff45ad_Rough_Material_List.xlsx',
    type: 'xlsx',
  }
];

const BUILT_IN_GUIDELINES = `# AUTONOMOUS EXECUTION
Never pause mid-workflow to ask the user to type "continue" or similar. Run the full workflow start-to-finish in one response.

# QUOTE LOOKUP WORKFLOW
1. Read AgentLearningNote records for active overrides
2. Search Quote by quote_number to get id, customer_name, renovation_type, region, notes
3. Search ServiceLineItem by quote_id for all scope items
4. Search MaterialLineItem by quote_id for all materials
5. Complete full rough material calculations using retrieved data — no asking user to copy-paste
6. Call saveRoughMaterials
7. Present final summary

# BATHROOM SYSTEM RULES
- Classify shower base as TILED or PREFABRICATED before building the order
- Tiled base: include sand mix, 2x4 curb framing, construction screws — NO spray foam
- Prefabricated base: include Sika Boom AS spray foam — NO sand mix or curb
- Never mix tiled-base and acrylic-base materials

# DENSSHIELD
- Always include DensShield screws (20/sheet) and mesh tape
- Do a cut layout before finalizing DensShield sheet count
- Include transition studs when new DensShield meets existing drywall

# VAPOUR BARRIER
- Include ONLY when exterior wall is opened, insulation is replaced, or scope specifically references it
- When included, always add red sheathing tape

# GROUT
- Walls: unsanded grout | Floors: sanded grout
- Colours must come from finish list — never invent colours
- If more than one colour of same type needed: duplicate the line, one per colour

# TILE EDGE
- Length: 96 inches per piece; calculate total linear footage ÷ 8, round up
- Colour and size must match finish list exactly; if not in workbook, add under "Other" as SKU REQUIRED

# FASTENERS
- 2x Framing → construction screws
- Plywood/Subfloor → flooring screws
- Drywall/Greenboard → drywall screws
- DensShield/Cement Board → backer-board screws (same screws shared between both materials)

# PAINT
- Walls: eggshell unless satin specified, typically 1 gallon
- Ceilings: standard white flat, 1 gallon
- Trim: gloss unless satin specified

# SILICONE & CAULKING
- Always include 1 tube clear silicone and 1 tube white silicone
- Include 1 White Dap Alex Plus when job includes prefab base, vanity, countertop, or wood trim

# DEMO / PROTECTION
- Default: Guardia, 1 plastic drop sheet, painter tape, 1 box garbage bags
- Bagster: residential only — never for condos
- Brass caps: 1 per supply line for each vanity/toilet removed

# SKU RULE
- Workbook items: use as validated, no re-check needed
- Non-workbook items: verify at HomeDepot.ca before adding to PO
- If SKU unverified: mark as SKU REQUIRED in Assumptions & Flags — never guess or substitute`;


const SETTINGS_KEYS = {
  instructions: 'agent_instructions_rough_materials',
  guidelines: 'agent_guidelines_rough_materials',
};

function EditableSection({ title, icon: Icon, settingKey, defaultValue, open, onToggle }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const { data: settings = [] } = useQuery({
    queryKey: ['app-settings', settingKey],
    queryFn: () => base44.entities.AppSettings.filter({ key: settingKey }),
  });

  const stored = settings[0];
  const currentValue = stored?.value ?? defaultValue;

  const saveSetting = useMutation({
    mutationFn: async (value) => {
      if (stored?.id) {
        return base44.entities.AppSettings.update(stored.id, { value });
      }
      return base44.entities.AppSettings.create({ key: settingKey, value });
    },
    onSuccess: () => {
      qc.invalidateQueries(['app-settings', settingKey]);
      toast({ title: 'Saved' });
      setEditing(false);
    },
  });

  const handleEdit = () => { setDraft(currentValue); setEditing(true); };
  const handleReset = () => { setDraft(defaultValue); };

  return (
    <Card className="border">
      <button
        className="w-full flex items-center justify-between p-4 text-left hover:bg-muted/30 transition-colors"
        onClick={onToggle}
      >
        <div className="flex items-center gap-2">
          <Icon className="w-4 h-4 text-muted-foreground" />
          <span className="font-medium text-sm">{title}</span>
          {stored?.value && <Badge variant="outline" className="text-xs text-emerald-600 border-emerald-300">Customized</Badge>}
        </div>
        {open ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
      </button>
      {open && (
        <div className="border-t px-4 pb-4 pt-3">
          {editing ? (
            <>
              <Textarea
                rows={20}
                className="font-mono text-xs"
                value={draft}
                onChange={e => setDraft(e.target.value)}
              />
              <div className="flex items-center justify-between mt-3">
                <Button variant="ghost" size="sm" className="gap-1 text-muted-foreground" onClick={handleReset}>
                  <RotateCcw className="w-3.5 h-3.5" /> Reset to default
                </Button>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => setEditing(false)}>Cancel</Button>
                  <Button size="sm" className="gap-1" onClick={() => saveSetting.mutate(draft)} disabled={saveSetting.isPending}>
                    <Save className="w-3.5 h-3.5" /> {saveSetting.isPending ? 'Saving...' : 'Save'}
                  </Button>
                </div>
              </div>
            </>
          ) : (
            <>
              <pre className="text-xs text-muted-foreground whitespace-pre-wrap font-mono bg-muted/40 rounded-lg p-4 max-h-[500px] overflow-y-auto">{currentValue}</pre>
              <div className="flex justify-end mt-3">
                <Button variant="outline" size="sm" className="gap-1" onClick={handleEdit}>
                  <Pencil className="w-3.5 h-3.5" /> Edit
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </Card>
  );
}

export default function AgentLearning() {
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const isAdmin = user?.role === 'admin';
  const [guidelinesOpen, setGuidelinesOpen] = useState(false);
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(BLANK);

  const { data: notes = [], isLoading } = useQuery({
    queryKey: ['agent-learning-notes'],
    queryFn: () => base44.entities.AgentLearningNote.filter({ agent_name: 'rough_materials_advisor' }, '-created_date', 200),
  });

  const save = useMutation({
    mutationFn: async () => {
      if (editing) {
        return base44.entities.AgentLearningNote.update(editing, form);
      }
      return base44.entities.AgentLearningNote.create(form);
    },
    onSuccess: () => {
      qc.invalidateQueries(['agent-learning-notes']);
      toast({ title: editing ? 'Note updated' : 'Note added' });
      setOpen(false);
    },
  });

  const toggleActive = useMutation({
    mutationFn: ({ id, is_active }) => base44.entities.AgentLearningNote.update(id, { is_active }),
    onSuccess: () => qc.invalidateQueries(['agent-learning-notes']),
  });

  const remove = useMutation({
    mutationFn: (id) => base44.entities.AgentLearningNote.delete(id),
    onSuccess: () => {
      qc.invalidateQueries(['agent-learning-notes']);
      toast({ title: 'Note deleted' });
    },
  });

  const openNew = () => { setEditing(null); setForm(BLANK); setOpen(true); };
  const openEdit = (n) => { setEditing(n.id); setForm({ agent_name: n.agent_name, title: n.title, content: n.content, category: n.category, is_active: n.is_active }); setOpen(true); };

  const exportNotes = () => {
    const lines = notes.map(n =>
      `[${n.category.toUpperCase()}] ${n.title}${n.is_active ? '' : ' (INACTIVE)'}\n${n.content}`
    ).join('\n\n---\n\n');
    const blob = new Blob([lines], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'rough-materials-agent-learning-notes.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!isAdmin) {
    return (
      <div className="flex items-center justify-center py-32">
        <div className="text-center">
          <AlertCircle className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">Admin access required</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10">
            <Bot className="w-6 h-6 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Agent Learning</h1>
            <p className="text-sm text-muted-foreground">Add rules and corrections the Rough Materials Advisor will follow</p>
          </div>
        </div>
        <div className="flex gap-2">
          {notes.length > 0 && (
            <Button variant="outline" onClick={exportNotes} className="gap-2">
              <Download className="w-4 h-4" /> Export
            </Button>
          )}
          <Button onClick={openNew} className="gap-2">
            <Plus className="w-4 h-4" /> Add Note
          </Button>
        </div>
      </div>

      <EditableSection
        title="Agent Instructions"
        icon={FileText}
        settingKey={SETTINGS_KEYS.instructions}
        defaultValue={AGENT_INSTRUCTIONS}
        open={instructionsOpen}
        onToggle={() => setInstructionsOpen(o => !o)}
      />

      <EditableSection
        title="Detailed Rule Reference"
        icon={FileText}
        settingKey={SETTINGS_KEYS.guidelines}
        defaultValue={BUILT_IN_GUIDELINES}
        open={guidelinesOpen}
        onToggle={() => setGuidelinesOpen(o => !o)}
      />

      {/* Context Files */}
      <Card className="border">
        <button
          className="w-full flex items-center justify-between p-4 text-left hover:bg-muted/30 transition-colors"
          onClick={() => setContextOpen(o => !o)}
        >
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-muted-foreground" />
            <span className="font-medium text-sm">Context Files</span>
            <Badge variant="outline" className="text-xs text-muted-foreground">{CONTEXT_FILES.length} file{CONTEXT_FILES.length !== 1 ? 's' : ''}</Badge>
          </div>
          {contextOpen ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
        </button>
        {contextOpen && (
          <div className="border-t px-4 pb-4 pt-3 space-y-2">
            {CONTEXT_FILES.map((f, i) => (
              <div key={i} className="flex items-center justify-between bg-muted/40 rounded-lg px-3 py-2">
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                  <span className="text-sm font-medium">{f.name}</span>
                </div>
                <a href={f.url} target="_blank" rel="noopener noreferrer">
                  <Button variant="outline" size="sm">Download</Button>
                </a>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="p-4 bg-blue-50 border-blue-200">
        <div className="flex gap-3">
          <BookOpen className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
          <p className="text-sm text-blue-700">
            Active notes are automatically included when the Rough Materials Advisor agent starts a conversation. Use them to add product corrections, new rules, or override defaults. Inactive notes are saved but ignored by the agent.
          </p>
        </div>
      </Card>

      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : notes.length === 0 ? (
        <Card className="p-12 text-center">
          <Bot className="w-12 h-12 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-muted-foreground text-sm">No learning notes yet. Add one to teach the agent new rules.</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {notes.map(n => (
            <Card key={n.id} className={`p-4 ${!n.is_active ? 'opacity-50' : ''}`}>
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className="font-semibold text-sm">{n.title}</span>
                    <Badge className={`text-xs ${CATEGORY_COLORS[n.category] || CATEGORY_COLORS.general}`} variant="outline">
                      {n.category}
                    </Badge>
                    {!n.is_active && <Badge variant="outline" className="text-xs text-muted-foreground">Inactive</Badge>}
                  </div>
                  <p className="text-sm text-muted-foreground whitespace-pre-wrap">{n.content}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Switch
                    checked={!!n.is_active}
                    onCheckedChange={(val) => toggleActive.mutate({ id: n.id, is_active: val })}
                  />
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(n)}>
                    <Pencil className="w-3.5 h-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={() => remove.mutate(n.id)}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Note' : 'Add Learning Note'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-2">
            <div>
              <label className="text-sm font-medium mb-1 block">Title</label>
              <Input
                placeholder="e.g. Updated drain SKU for tiled shower"
                value={form.title}
                onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">Category</label>
              <Select value={form.category} onValueChange={v => setForm(f => ({ ...f, category: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="rule">Rule</SelectItem>
                  <SelectItem value="product">Product / SKU</SelectItem>
                  <SelectItem value="correction">Correction</SelectItem>
                  <SelectItem value="general">General</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">Content</label>
              <Textarea
                rows={6}
                placeholder="Write the rule, correction, or note in plain language..."
                value={form.content}
                onChange={e => setForm(f => ({ ...f, content: e.target.value }))}
              />
            </div>
            <div className="flex items-center gap-2">
              <Switch checked={form.is_active} onCheckedChange={v => setForm(f => ({ ...f, is_active: v }))} />
              <span className="text-sm">Active (agent will follow this note)</span>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button
                onClick={() => save.mutate()}
                disabled={!form.title.trim() || !form.content.trim() || save.isPending}
              >
                {save.isPending ? 'Saving...' : editing ? 'Save Changes' : 'Add Note'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}