// The tracking Gantt plots only the tasks that belong to the job's scheduling
// template. A ScheduleTask copied from a template carries task_id (t1, t2, ...)
// plus the template_id it came from; a task a scheduler added by hand gets a
// generated id (custom_...) and is not part of the template, so it is left off
// the timeline. Legacy jobs whose tasks carry no template information are
// passed through untouched.

const HOME_RENOS_ALIAS = 'Full Kitchen Renovation';

export function templateTaskIdSets(templates = []) {
  const byId = new Map();
  const byReno = new Map();
  (templates || []).forEach(tpl => {
    if (!tpl?.id) return;
    const ids = new Set((tpl.tasks || []).map(t => t.task_id).filter(Boolean));
    byId.set(tpl.id, ids);
    if (tpl.renovation_type && !byReno.has(tpl.renovation_type)) {
      byReno.set(tpl.renovation_type, ids);
    }
  });
  return { byId, byReno };
}

function renoKeys(renovationType) {
  if (!renovationType) return [];
  return renovationType === 'Home Renos'
    ? ['Home Renos', HOME_RENOS_ALIAS]
    : [renovationType];
}

export function isTemplateTask(task, quote, sets) {
  const direct = task?.template_id ? sets.byId.get(task.template_id) : null;
  if (direct) return direct.has(task.task_id);
  for (const key of renoKeys(quote?.renovation_type)) {
    const ids = sets.byReno.get(key);
    if (ids) return ids.has(task.task_id);
  }
  return true; // no template to check against — leave the saved schedule as-is
}

// Groups the job's saved tasks by quote, dropping any task that is not part of
// the template. Returns { tasksByQuote, scheduledQuoteIds } so the caller knows
// which jobs already have a saved schedule.
export function filterTemplateTasks(tasksByQuote = {}, quotes = [], templates = []) {
  const sets = templateTaskIdSets(templates);
  const quoteById = {};
  quotes.forEach(q => { quoteById[q.id] = q; });

  const filtered = {};
  const scheduledQuoteIds = new Set();
  Object.entries(tasksByQuote).forEach(([quoteId, tasks]) => {
    if (tasks?.length) scheduledQuoteIds.add(quoteId);
    filtered[quoteId] = (tasks || []).filter(t => isTemplateTask(t, quoteById[quoteId], sets));
  });
  return { tasksByQuote: filtered, scheduledQuoteIds };
}