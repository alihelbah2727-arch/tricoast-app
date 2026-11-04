import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { autoAssignRep } from '../../shared/autoAssignRep.ts';
import { importMetaLead } from '../../shared/importMetaLead.js';
Deno.serve((req) => importMetaLead(req, {
  key: Deno.env.get('META_MAKE_IMPORT_KEY'),
  client: createClientFromRequest,
  assign: autoAssignRep,
}));
