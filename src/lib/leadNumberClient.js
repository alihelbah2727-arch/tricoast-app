// The next lead number, for screens that create a lead (L19).
// Every lead should get a number when it is created; several screens used to create leads
// with none (Customers, New Quote, the quote's customer section, Bulk Import), so the
// number was only filled in later when someone opened and saved the lead.
// Uses the same rule as the server (generateLeadNumber: highest number on record + 1).
// Returns null when the number cannot be fetched: the lead is still created, as before.
export async function fetchNextLeadNumber(base44) {
  try {
    const res = await base44.functions.invoke('generateLeadNumber');
    const n = res?.data?.lead_number;
    return n ? String(n) : null;
  } catch {
    return null;
  }
}
