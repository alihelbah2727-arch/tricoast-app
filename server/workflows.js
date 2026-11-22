// Opt-in workflow runner (LOCAL_WORKFLOWS=1). Placeholder: the 81 automations in
// base44/workflows are not run by the local server yet. See server/README.md.
export function startWorkflowRunner({ log = () => {} } = {}) {
  log('[workflows] LOCAL_WORKFLOWS=1 is set, but the workflow runner is not implemented yet; no automations run.');
  return { stop() {} };
}
