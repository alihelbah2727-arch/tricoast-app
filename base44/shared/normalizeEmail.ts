// Shared email normalization. Lowercases recipient addresses so leads are
// stored consistently and outbound email goes to a normalized address —
// case variations in user input or parsed payloads never produce duplicate
// records or mismatched recipients.

// Lowercase + trim a single email address. Returns '' for falsy input.
export function normalizeEmail(email: string | null | undefined): string {
  if (!email) return '';
  return String(email).trim().toLowerCase();
}

// Lowercase + trim a single address or an array of addresses, dropping empties.
// Accepts a string, an array, or a comma-separated string and always returns
// an array of clean lowercase addresses (empty array for no input).
export function normalizeEmailList(
  emails: string | string[] | null | undefined
): string[] {
  if (emails == null) return [];
  const arr = Array.isArray(emails)
    ? emails
    : String(emails).split(',').map((s) => s.trim()).filter(Boolean);
  return arr.map((e) => String(e).trim().toLowerCase()).filter(Boolean);
}