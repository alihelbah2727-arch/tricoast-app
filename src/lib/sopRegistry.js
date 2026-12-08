import {
  SOPModuleQuoteBuilder,
  SOPModuleScheduling,
  SOPModulePurchasing,
  SOPModuleVOC,
  SOPModuleAI,
  SOPModuleHR,
  SOPModuleFinanceHub,
  SOPProjectManager,
} from '@/components/sop/SOPModules';
import { ROLE_LABELS } from '@/lib/roleLabels';

// The SOPs that already exist in the app's documentation, exposed so Resources can
// render them for the role they are published to. Nothing here duplicates SOP text:
// each entry points at the live module component.
export const SOP_MODULES = [
  { key: 'module-quotes', title: 'Quote Builder', category: 'Sales', defaultRole: 'user', Component: SOPModuleQuoteBuilder },
  { key: 'module-scheduling', title: 'Scheduling Dashboard', category: 'Scheduling', defaultRole: 'scheduling', Component: SOPModuleScheduling },
  { key: 'module-purchasing', title: 'Purchasing', category: 'Purchasing', defaultRole: 'po_orderer', Component: SOPModulePurchasing },
  { key: 'module-voc', title: 'VOC Reviews', category: 'Quality', defaultRole: 'sales_manager', Component: SOPModuleVOC },
  { key: 'module-ai', title: 'AI Features', category: 'System', defaultRole: 'admin', Component: SOPModuleAI },
  { key: 'module-hr', title: 'HR & Compliance', category: 'HR', defaultRole: 'admin', Component: SOPModuleHR },
  { key: 'module-finance', title: 'Finance Hub', category: 'Finance', defaultRole: 'finance', Component: SOPModuleFinanceHub },
  { key: 'module-pm', title: 'Project Manager', category: 'Project Management', defaultRole: 'project_manager', Component: SOPProjectManager },
];

export const sopByKey = (key) => SOP_MODULES.find((m) => m.key === key);

export const roleOptions = Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label }));

export const roleLabel = (role) => ROLE_LABELS[role] || role;