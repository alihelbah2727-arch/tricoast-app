/**
 * Switches for the Scheduling Hub's automated customer emails.
 *
 * Both are turned off for now: saving a tentative or confirmed start date no
 * longer emails the customer on its own. The manual "Send Tentative Start
 * Email" and "Send Confirmation Email" actions still send on demand, so a
 * scheduler can reach out by hand. Flip a flag back to true to re-enable the
 * automatic send.
 */
export const AUTO_TENTATIVE_START_EMAIL = false;
export const AUTO_CONFIRMED_START_EMAIL = false;