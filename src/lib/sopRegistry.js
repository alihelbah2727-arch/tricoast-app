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
import SOPConsultant from '@/components/sop/SOPConsultant';
import SOPRoleAdmin from '@/components/sop/RoleSOPAdmin';
import SOPRoleSalesManager from '@/components/sop/RoleSOPSalesManager';
import SOPRoleScheduling from '@/components/sop/RoleSOPScheduling';
import SOPRolePoOrderer from '@/components/sop/RoleSOPPoOrderer';
import SOPRoleFinance from '@/components/sop/RoleSOPFinance';
import SOPRoleContractor from '@/components/sop/RoleSOPContractor';
import SOPRoleDataAdmin from '@/components/sop/RoleSOPDataAdmin';
import SOPRoleProjectManager from '@/components/sop/RoleSOPProjectManager';
import { ROLE_LABELS } from '@/lib/roleLabels';

// The SOPs that already exist in the app's documentation, exposed so Resources can
// render them for the role they are published to. Nothing here duplicates SOP text:
// each entry points at the live module component.
//
// Two kinds are listed: the role SOPs (what a role is responsible for) and the
// module SOPs (how a part of the OS works). Every role that has a written SOP
// appears here, so a role's page can always be published to it.
export const SOP_MODULES = [
  // Role SOPs
  { key: 'role-admin', title: 'Admin', category: 'Roles', defaultRole: 'admin', Component: SOPRoleAdmin },
  { key: 'role-consultant', title: 'Consultant', category: 'Roles', defaultRole: 'user', Component: SOPConsultant },
  { key: 'role-sales-manager', title: 'Sales Manager', category: 'Roles', defaultRole: 'sales_manager', Component: SOPRoleSalesManager },
  { key: 'role-scheduling', title: 'Scheduling', category: 'Roles', defaultRole: 'scheduling', Component: SOPRoleScheduling },
  { key: 'role-po-orderer', title: 'PO Orderer / Purchasing', category: 'Roles', defaultRole: 'po_orderer', Component: SOPRolePoOrderer },
  { key: 'role-finance', title: 'Finance', category: 'Roles', defaultRole: 'finance', Component: SOPRoleFinance },
  { key: 'role-contractor', title: 'Contractor', category: 'Roles', defaultRole: 'contractor', Component: SOPRoleContractor },
  { key: 'role-data-admin', title: 'Data Admin', category: 'Roles', defaultRole: 'data_admin', Component: SOPRoleDataAdmin },
  { key: 'role-project-manager', title: 'Project Manager', category: 'Roles', defaultRole: 'project_manager', Component: SOPRoleProjectManager },

  // Module SOPs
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