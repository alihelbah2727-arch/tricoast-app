/**
 * Contract dates for Bob Moulton jobs — server-side mirror of
 * src/lib/bobMoultonContractDates.js, used by the contract builders that render
 * the PDF and the signed-contract email.
 *
 * These jobs print the date the contract was actually SENT on the contract and
 * on the job record — never the quote date, the document generation date or the
 * signature date — and their commencement date is set seven weeks after that
 * send date. Every other job keeps its existing contract dates untouched.
 */
export const BOB_MOULTON_CUSTOMER = 'bob moulton';
export const BOB_MOULTON_COMMENCEMENT_WEEKS = 7;

const normalize = (value: any) => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');

export const isBobMoultonJob = (quote: any) => normalize(quote?.customer_name) === BOB_MOULTON_CUSTOMER;

const isoDate = (value: any) => {
  const raw = String(value || '');
  return /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : '';
};

const todayISO = () => new Date().toLocaleDateString('en-CA');

/** Date the contract was actually sent, or '' when it has not been sent yet. */
export const bobMoultonSendDate = (quote: any) => {
  if (!isBobMoultonJob(quote)) return '';
  return isoDate(quote?.contract_sent_date) || isoDate(quote?.last_sent_at);
};

/** Date printed on the contract: the send date, or today while it is still being prepared. */
export const bobMoultonContractDate = (quote: any) => {
  if (!isBobMoultonJob(quote)) return '';
  return bobMoultonSendDate(quote) || todayISO();
};

/** Commencement date printed on the contract: seven weeks after the send date. */
export const bobMoultonCommencementDate = (quote: any) => {
  if (!isBobMoultonJob(quote)) return '';
  const base = bobMoultonSendDate(quote) || todayISO();
  const d = new Date(`${base}T12:00:00`);
  d.setDate(d.getDate() + BOB_MOULTON_COMMENCEMENT_WEEKS * 7);
  return d.toLocaleDateString('en-CA');
};