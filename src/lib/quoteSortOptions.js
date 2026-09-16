// Shared quote sort options used by the Scheduling filter bar and other job lists.
export const QUOTE_SORT_OPTIONS = [
  { value: 'updated_desc', label: 'Newest updated' },
  { value: 'updated_asc',  label: 'Oldest updated' },
  { value: 'created_desc', label: 'Newest created' },
  { value: 'created_asc',  label: 'Oldest created' },
  { value: 'sold_desc',    label: 'Newest sold' },
  { value: 'sold_asc',     label: 'Oldest sold' },
  { value: 'start_asc',    label: 'Soonest start' },
  { value: 'quote_asc',    label: 'Quote # A→Z' },
  { value: 'quote_desc',   label: 'Quote # Z→A' },
];

export function sortQuotesByMode(arr, sortMode) {
  const list = [...arr];
  const ts = (q, key) => (q[key] ? new Date(q[key]).getTime() : 0);
  switch (sortMode) {
    case 'updated_asc':  return list.sort((a, b) => ts(a, 'updated_date') - ts(b, 'updated_date'));
    case 'created_desc': return list.sort((a, b) => ts(b, 'created_date') - ts(a, 'created_date'));
    case 'created_asc':  return list.sort((a, b) => ts(a, 'created_date') - ts(b, 'created_date'));
    case 'sold_desc':    return list.sort((a, b) => ts(b, 'sold_date') - ts(a, 'sold_date'));
    case 'sold_asc':     return list.sort((a, b) => ts(a, 'sold_date') - ts(b, 'sold_date'));
    case 'start_asc':    return list.sort((a, b) => {
      const av = a.job_start_date ? new Date(a.job_start_date).getTime() : Infinity;
      const bv = b.job_start_date ? new Date(b.job_start_date).getTime() : Infinity;
      return av - bv;
    });
    case 'quote_asc':    return list.sort((a, b) => (a.quote_number || '').localeCompare(b.quote_number || ''));
    case 'quote_desc':   return list.sort((a, b) => (b.quote_number || '').localeCompare(a.quote_number || ''));
    case 'updated_desc':
    default:            return list.sort((a, b) => ts(b, 'updated_date') - ts(a, 'updated_date'));
  }
}