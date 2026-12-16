# New UI: what it needs from the backend

Branch: `new-ui`. Last updated: 2026-12-14.

The new UI is mostly screen code (`src/`). This file lists every place where the screens depend on something outside `src/`: a data definition, an access rule or a backend function. It is the list to work from before any of this goes near the live app.

Keep it current: when a new-UI change needs anything on the backend, add it here in the same piece of work. Questions that need an answer from someone go in [open-questions.md](open-questions.md).

## Summary

| ID | What | Kind | State on `new-ui` |
|---|---|---|---|
| B1 | Activity record: new types and fields | Data definition | Changed on the branch |
| B2 | Stale-lead reminder follows contact, not "record saved" | Function | Changed on the branch |
| B3 | Quote fields for managers and admins only | Access rule or function | **Screen only. Not enforced.** |
| B4 | "Needs attention" for a consultant misses contact logged by others | Function | **Not built** |
| B5 | A voicemail still moves a lead to In Progress | Workflow | **Decision needed** |
| B6 | Site visit dates set by the backend are not recorded in Activity | Functions | **Not built** |
| B7 | Notices for the new activity types | Function | **Not checked** |
| B8 | Access details added after a quote exists do not reach the quote | Function | **Not verified, not built** |
| B9 | Email log entry when a team note is emailed to the consultant | None needed | Works with the existing function |
| B10 | Cancelling one quote closes the whole lead | Function | **Fault in the app. Not fixed.** |
| B11 | Cooling-off period is in the contracts but nothing tracks it | Function, data | **Not built. Legal question first.** |
| B12 | A quote can become Sold without the customer signing | Function, data definition, access rule | Upload path flagged and notified on the branch. **Not enforced.** |
| B13 | Messages to the customer in a quote's Comments | Function, data definition | Works on the branch with no backend change. **Customer is not told about a reply.** |
| B14 | Quote activity log is mostly autosaves | Function | Hidden on the screen. **Still written.** |
| B15 | Consultant invoices show $0: they read the payout field, not the amount owed | Function | Commission page corrected on the branch. Invoice emails **not fixed** (backend). |
| B16 | Sales manager role: HR access, alerts by region, user edits, a broken installer save | Access rules, functions | **Not built.** Owner decisions 2026-12-14. |
| B17 | Payment fields: only finance, admin and sales manager may change them | Access rule (per field) | **Not built.** Owner decision 2026-12-14. |
| B18 | A reason is required for On Hold and Pending, and for Lost and No Opportunity on every path | Function or workflow on Lead | Screens changed on the branch. Server check **not built.** Owner decision 2026-12-14. |

"Changed on the branch" means the file is edited on `new-ui` and runs on the local copy. Nothing here has been deployed to Base44.

## Must not go to live

These exist only so the app runs on the owner's PC. They are not backend changes for Base44.

- Everything under `server/` (the local stand-in for Base44), including `server/dataSource.js`, the access-rule enforcement in `server/rls.js` and `server/platform/fakeBase44.js`, and the "sign in as" and "data source" addresses in `server/app.js`.
- The proxy setting in `vite.config.js`. It only applies when the app is started with `npm run dev:local`.
- `src/components/DataSourceSwitch.jsx` and the "choose who to view as" step in `src/components/RoleSwitcher.jsx`. Both call addresses that exist only on the local server (`/api/apps/local-data-source`, `/api/apps/local-users`, `/api/apps/local-sign-in-as`). On Base44 those return 404 and the controls stay hidden, so they are harmless, but they have no purpose there.

---

## B1. Activity record: new types and fields

**File:** `base44/entities/LeadActivity.jsonc`

| Change | Used for |
|---|---|
| `type` gains `team_note` | A message between staff. Does not count as contact with the customer. |
| `type` gains `site_visit` | Written whenever a lead's site visit date is set, moved or removed. |
| New field `call_outcome`: `spoke`, `message`, `no_answer` | How a phone call went. Only `spoke` counts as reaching the customer. |
| New fields `completed_at`, `completed_by` | A follow-up marked done. |

**Why it matters:** the local server does not check a record against its definition. Base44 may. If it does, saving a `team_note` or `site_visit` entry from the new screens fails on live until this definition is deployed.

**Old records:** nothing is migrated. Screens read old entries as they are (`src/lib/leadContact.js`): a call with no `call_outcome` has its outcome read from its note where the note says so plainly, and otherwise counts as contact; a follow-up with no `completed_at` counts as dealt with when the customer was contacted on or after its date.

**Access rule to check:** the "Mark done" button updates an existing activity. The current rule lets the author, a mentioned person, and the roles admin, sales_manager, data_admin and user update any activity. That is enough for the button. It is also wider than it needs to be: any consultant can edit any other person's entry.

## B2. Stale-lead reminder follows contact

**File:** `base44/functions/staleLadReminder/entry.ts`

**Before:** a lead was "untouched" when its record had not been saved for 48 hours (`updated_date`). Saving any field, such as a parking note, took a neglected lead off the reminder.

**Now:** a lead is untouched when nobody has logged a call, text or email on it for 48 hours. With none logged, the clock runs from when the lead came in. Leads with no contact for more than 30 days are left out, as on the Sales page.

**How:** the function reads open, assigned leads created more than 48 hours ago, then reads the last 30 days of `LeadActivity` (up to 10,000 records) and keeps the newest call, text or email per lead. It filters by type in code, because `$in` in a function's query is not trusted here (see the project brief, section 8).

**Proof:** Test Lab case L24. On live code (`35f216e`) the edited lead drops off the reminder. On `new-ui` it stays.

**Known side effect:** Test Lab case L12 sets up its leads by back-dating `updated_date` only. Under the new rule those leads look new, so L12 reports a different result on `new-ui`. The test's set-up needs the same correction L24 received (back-date `created_date` too).

**Not covered:** the reminder does not yet count a quote being sent or a site visit as contact. The Sales page list does (`staleLeads` in `src/lib/leadContact.js`). The two should match.

## B3. Quote fields for managers and admins only

**Screen files:** `src/components/quote/QuoteDetailsFields.jsx`, `src/components/quote/CustomerSection.jsx`

On the screen, a consultant can no longer change these on a quote. A sales manager or admin can.

| Field | Rule on the screen |
|---|---|
| `status` | Manager or admin only |
| `quote_date` | Manager or admin only, once it has a value |
| `customer_id` (and with it name, email, phone, address, `lead_id`) | Manager or admin only, once the quote is saved and belongs to a lead |
| `store_number`, `store_name`, `district` | Manager or admin only, once a store is set |
| `renovation_type` | Consultant until the quote is sent; manager or admin after |
| `region`, `sales_rep_name`, `sales_rep_email` | Manager or admin only (already the case) |

**The gap:** this is a screen lock only. The quote's update rule lets the quote's own consultant write any field, and it also lets every scheduling, finance, contract_admin, po_orderer, project_manager, data_admin and subcontractor account write any quote. Anyone who bypasses the screen can still change these fields.

**What is needed:** Base44 access rules work per record, not per field, so the check has to be in code. Either route these fields through a function that checks the caller's role and compares against the stored quote, or add the check to the function that saves the quote. The function must read the stored quote by id and the caller's role from the session, never from the request (ground rule 4 in the project brief).

**Related, already in the code review:** the subcontractor role on the quote's read and update rules (finding S13).

**Owner decision, 2026-12-14 (open question O30), changed the same day:** consultants keep the status menu on the Quotes list for quotes that are not Sold, as before. The procedure also sets the status by itself (sending sets Sent, the e-signature or an uploaded paper contract sets Sold). No server change is wanted for `status` now. The Test Lab keeps QA03 as "behaviour to confirm".

**Approving a quote (found 2026-12-14):** Approve is a direct save of the quote from the preview screen, like custom lines (B16.5). The quote's update rule lets its own consultant save it, so a consultant who must get approval can approve their own quote (Test Lab QA07). Who may approve is the owner's call (O27); enforcing it needs the same server check as the other B3 fields (`approval_status`, `approved_by`, `approved_at`).

## B4. "Needs attention" for a consultant misses contact logged by others

**Screen file:** `src/pages/Leads.jsx` (the query named `lead-activities-for-flag`)

The Sales page works out which leads have had no contact by reading `LeadActivity` directly. The read rule only returns entries the signed-in person wrote or was mentioned in, unless they are an admin, sales manager or data admin. On live, data admins log a large share of the calls (436 of 1,378 in a three-month sample).

**Effect:** for a consultant, a lead that the office phoned yesterday can still show as "no contact in 48 hours".

**What is needed:** a function that returns, for the caller's own leads, the time of the newest call, text or email by anyone. `getLeadActivities` already returns full history for a list of lead ids with the right permission check, and could be reused or given a lighter "last contact only" mode.

## B5. A voicemail still moves a lead to In Progress

**File:** `base44/workflows/Auto-Progress Lead on Interaction.jsonc` and `base44/functions/autoProgressLead/entry.ts`

When any `phone_call`, `text`, `email` or `follow_up` activity is created on a New lead, this workflow moves the lead to In Progress.

The new screens record how a call went. A call saved as "Left a message" or "No answer" still triggers the move.

**Decision for the owner:** should a lead leave New on any attempt (today's behaviour), or only when the customer was reached (`call_outcome` = `spoke`), a text or email was sent, or a follow-up was set? If the second, the function needs to read `call_outcome`.

**Already changed on the screen:** the "First call" date (`pre_qualifying_date`) is now only filled in when a call is saved as "Spoke to them" (`src/components/leads/LeadActivityPanel.jsx`). The older log form (`ActivityLogComposer.jsx`), still used outside the lead overview, fills it in on any call.

## B6. Site visit dates set by the backend are not recorded in Activity

**Screen file:** `src/lib/siteVisitLog.js`

A lead holds one site visit date. The new screens add an Activity entry (`type: site_visit`) whenever a person sets, moves or removes it, from the lead's date field, the Schedule pop-up or the lead's details.

These backend paths also write `site_visit_date` on a lead and do not add the entry:

- `bookAICallAppointment`, `vapiBookAppointment` (the AI call booking a visit)
- `createQuoteFromLead` (stamps the lead when a quote is created)
- `importHistoricalLeads` (sets it on leads it creates)

`processLeadCallOutcome` also updates the lead after an AI call; whether it writes the date itself was not traced.

**What is needed:** the same entry written from those functions, or one workflow on the Lead record that writes it whenever `site_visit_date` changes. The workflow is the better choice: it covers every path, including ones added later.

**Also on the screen side, not done yet:** saving a quote in the quote editor writes the quote's site visit date back to the lead (`src/pages/QuoteBuilder.jsx`, near line 743). That path does not add the entry either. A workflow would cover it too.

## B7. Notices for the new activity types

**File:** `base44/functions/notifyLeadActivity/entry.ts`

The new Activity panel calls this function after every entry, passing `activity_type` as `phone_call`, `text`, `follow_up` or `team_note`. It has not been checked how the function words its notice for `team_note`, which it has never been sent before. Site visit entries do not call it.

## B8. Access details added after a quote exists

**Files:** `base44/functions/createQuoteFromLead/entry.ts`, `base44/functions/syncLeadContactToQuotes/entry.ts`

Buzz code, lockbox code, parking and concierge details are copied from the lead to the quote once, when the quote is created. The sync that runs when a lead is edited covers name, phone, email and address.

**Suspected gap, not yet tested:** access details entered on the lead after its quotes exist do not reach those quotes. Scheduling, trades and purchase orders read them from the quote.

**If confirmed:** add the access fields to `syncLeadContactToQuotes`, or have the screens that need them read from the lead.

## B9. Team note emailed to the consultant

No backend change. A team note with "Also email it to the assigned consultant" ticked calls the existing `sendEmail` function, which writes its own email log record. The note is the Activity entry, so no second entry is added.

## B10. Cancelling one quote closes the whole lead

**File:** `base44/functions/cancelQuote/entry.ts`

When a quote is cancelled, the function sets the quote's lead to "No Opportunity" with the reason "Project Cancelled". It does this whenever the quote has a lead, without looking at the lead's other quotes.

**Effect:** on a lead where one quote is sold and a leftover draft is cancelled, the lead is marked "No Opportunity" although it has a sold job. In a three-month sample, 391 of 1,267 leads with quotes had more than one quote.

**What the new UI did about it:** the lead screen briefly had a "Cancel this quote" button on leftover quotes. It was removed on 2026-12-13 for this reason. Leftover quotes are still marked "Not chosen".

**What is needed:** only close the lead when it has no other quote that is sold or still open.

**Proof:** Test Lab cases M25 (the lead is closed although another quote is sold) and M24 (a placed order is flagged and nobody is told). Both reproduce on live code `35f216e`.

**No notice is sent.** The function returns how many orders it rejected and how many it flagged, but the cancel pop-up does not show those numbers, no email or in-app notification goes out, no automation runs on a cancelled quote, and the daily summary email does not list flagged orders. Who should be told is question O17.

**Nothing is cancelled with the store.** Purchase orders reach Home Depot and other vendors by email (`sendPOEmail`, `createOutlookDraftWithPO`). The electronic order link to Home Depot (`hdSfiOrderOutbound`) is a stub: its own header says the endpoint has not been received from Home Depot. There is no cancel message of any kind. An inbound link (`hdSfiStatus`) can mark an order Cancelled when Home Depot says so, but nothing goes the other way. A person in purchasing has to contact the store.

**What cancelling does do, for reference:** clears the quote's scheduled trade dates; rejects material orders not yet placed; flags orders already placed or received as "pending approval" with a void-or-credit note and an audit entry. It sends no notice to purchasing, and it does not touch schedule tasks, rough material lists or payment records. Setting a quote's status to "Cancelled" by hand in the quote editor runs none of this.

## B11. Cooling-off period

**Files:** `src/lib/contractUtils.js`, `base44/shared/contractBuilders.ts`

The Ontario, Alberta and British Columbia contracts give the customer ten days to cancel. The private contract and the add-on contract have no such clause. Nothing in the app records when the ten days end, shows it, or holds scheduling, material ordering or commission until then.

**What is needed, after the lawyer confirms the period per province (question L2):** a cancel-by date stored when the customer signs, shown on the job, and a decision on what waits for it.

## B12. Ways a quote becomes Sold without the customer signing

The intended rule: a quote is sold when the customer signs. `submitCustomerSignature` does that on the server. Four other paths also set `Sold`, all from the browser:

| Path | Where | What it does |
|---|---|---|
| Upload a contract signed on paper | `src/pages/QuotePreview.jsx`, upload handler | Uploading any PDF, JPG or PNG sets status Sold and writes the file's address into both signature fields and both signature dates. No role check on the screen. Nothing checks that the file is a signed contract. |
| Admin override | `src/components/quote/QuoteStatusSelect.jsx` | An admin can pick Sold with no signature. A message says "Admin override"; no reason is recorded. |
| Both signatures present | `src/pages/QuoteBuilder.jsx`, save | Saving a quote that holds both signatures promotes it to Sold. |
| Unrecognised status | `src/pages/QuoteBuilder.jsx`, save ("Sanitize status") | A status not in the allowed list is replaced with Sold. |

**Why it matters:** Sold locks the contract value, starts the payment schedule and commission, and closes the lead. The quote's update rule lets its own consultant, and several other roles, write the status field directly, so none of these paths is enforced on the server.

**What is needed:** setting Sold should happen in one server function that checks who is asking and what evidence there is (a signature captured by the signing page, or an uploaded contract with the uploader's role and a reason), and nowhere else. The unrecognised-status fallback should refuse the save, not choose Sold.

**Owner's decision, 2026-12-13:** any sale made by a manual upload is flagged for review by an admin or sales manager, and they are notified.

**Built on the branch:**

- `base44/entities/Quote.jsonc`: new fields `sold_review_status` (needs_review, confirmed, rejected), `sold_review_reason`, `sold_review_requested_by`, `sold_review_requested_at`, `sold_review_decided_by`, `sold_review_decided_at`, `sold_review_note`.
- `base44/functions/notifySoldByUpload/entry.ts` (new): requires a signed-in caller, re-reads the quote by id, and only acts when the quote is waiting for review. It sends an in-app notification and an email to every admin and to the sales managers for the quote's region (a manager with no regions covers all), leaving out the person who uploaded. On the local copy with the live data it reached 7 admins and 1 sales manager; a call with no sign-in was refused with 401.
- The upload step (`src/pages/QuotePreview.jsx`) sets the flag and calls the function. `src/components/quote/SoldReviewBanner.jsx` shows the flag on the quote view and the quote editor, where an admin or sales manager can confirm the sale or flag it as not valid with a reason. The lead's quote card shows a "Sold by upload · needs review" tag.

**Still needed on the backend:**

1. **Enforcement.** The flag and the review are written from the browser. The quote's update rule lets the consultant write `sold_review_status` directly, so a consultant could confirm their own sale by bypassing the screen. Setting and deciding the review belongs in a server function that checks the caller's role.
2. **The quote is Sold at once.** The review comes after: the contract value is locked, the lead is closed and commission starts before anyone has looked. If the owner wants the sale held until a manager confirms, that is a change to when the status is set.
3. **A rejected sale stays Sold.** Flagging it as not valid records the decision and shows a red bar; it does not undo the sale. Undoing a sale (unlocking the value, reopening the lead, reversing commission) needs its own function.
4. **A notification rule.** The other notices can be switched per role in Notification Rules. This one is not listed there.
5. **The other three paths** in the table above are unchanged.

**Not built on the screens either:** a list of all sales waiting for review. Reviewers reach each one from its notification, its email, or the tag on the lead.

## B13. Messages to the customer in a quote's Comments

**What the new UI does.** The Comments panel on a quote now asks who the message is for: "Staff note" (the default) or "Message the customer". Each message carries a tag: "Customer" (written by the customer on their quote page), "Sent to customer" or "Staff only".

**How it works without a backend change.** The customer's quote page (`getPublicQuoteComments`) already shows comments whose `author_role` is `customer` or `consultant`. Nothing in the app ever saved `consultant` (on the copy: 64 `user`, 11 `customer`, 5 `admin`, 3 `sales_manager`, 1 `sales`, 7 blank). A message to the customer is now saved with `author_role: 'consultant'`, so the customer page shows it. Staff notes keep the writer's own role and stay hidden from the customer. Checked on the local copy: the staff note saved as `admin`, the customer message as `consultant`, and only the customer message matches what the customer page returns.

**What the backend should change.**

1. **Tell the customer.** The customer is not emailed or texted when staff write to them. They see the message only if they reopen their quote link. A function should send them a short notice with the link (and log it in the email log).
2. **A proper field for who sees it.** Using `author_role: 'consultant'` as the switch means the message no longer records the writer's real role (an admin writing to the customer is saved as "consultant"). Better: add `visible_to_customer` (true/false) to QuoteComment, have `getPublicQuoteComments` use it, and keep `author_role` as the real role. Existing customer comments would need `visible_to_customer: true`.
3. **The customer page gets whole comment records.** `getPublicQuoteComments` returns each matching comment as stored, including the writer's email address and @mentioned staff emails, and it asks only for the quote id (no link token). Once staff messages reach customers, it should return only the message, date and the writer's first name, and check the customer's link token.
4. **Staff notified as before.** People already in the discussion and anyone @mentioned still get a notice and an email for both kinds of message. That is unchanged.

## B14. Quote activity log is mostly autosaves

On the copy, 16,396 of 19,649 quote activity entries are "line items saved" and 860 are "duplicate save blocked" (88%). One quote has 547 autosave entries.

**What the new UI does.** The quote's Activity panel and the admin activity log hide autosaves by default, with a "Show N autosaves" link. Both now load up to 1,000 entries instead of 200 or 100, because otherwise the autosaves pushed the real events off the end of the list: on the quote checked, 197 of the latest 200 entries were autosaves.

**What the backend should change.** `saveQuoteLineItems` should not write an activity entry for every save. Either write one only when something a person would care about changed (a line added or removed, a price changed), or keep autosave entries in a separate, short-lived log. Until then the list grows with every keystroke pause, and quotes with more than 1,000 entries will still lose their oldest real events on screen.

## B15. Verified payments with no commission recorded

*Corrected 2026-12-13. An earlier version of this entry misread `commission_paid_1/2/3` as "the commission owed for that payment". It is the amount finance has **paid out** to the consultant. Finance sets it with "Mark Paid", and verifying a customer payment deliberately leaves it alone (`populateCommissionOnVerification`, `src/lib/commissionPaidStatus.js`). So "260 verified payments with no amount" means 260 payments whose commission has not been paid out yet. That is not missing data.*

**The real problem.** The three functions that send the consultant's invoice to finance (`sendConsultantBatchInvoice`, `sendConsultantUploadedInvoice`, `sendConsultantInvoice`) put `commission_paid_N` on the invoice as "Commission Owed". Before finance pays, that field is 0. So an invoice sent at the right time, before payout, tells finance $0.00.
- Finance's own Consultant Invoices panel already works around this: it shows the expected share, with a code comment saying why.
- The emails and the old My Commission screen do not.
- This is the "$0 commission bills" item in the brief's data repair list.

**How billing and payout actually line up on the copy** (verified payments):

| | P1 | P2 | P3 |
|---|---|---|---|
| Billed, then paid | 52 | 23 | 6 |
| Billed, not paid yet | 8 | 13 | 7 |
| **Paid without ever being billed** | 133 | 78 | 35 |
| Not billed, not paid | 77 | 85 | 70 |

Finance pays most commission without an invoice in the app (246 payments). The invoice step is either done outside the app or not enforced.

**What the backend should change.** The invoice functions should compute the expected share for each payment (the same split as `computeMilestones`) instead of reading `commission_paid_N`. They should also refuse to bill a payment that has already been paid out. The share rule (40/40/20, or in proportion to the payment amounts) needs finance's sign-off; see open question O21.

**New UI status (fixed on the branch).** The Commission page now reads the fields correctly (`src/lib/consultantCommission.js`, tested in `tests/consultantCommission.test.js`). It shows four parts:
- **Paid to you**: what finance paid out.
- **Awaiting payout**: billed, not paid yet.
- **Ready to bill**: verified, not billed, nothing paid out.
- **Waiting on customer.**

A payment finance has already paid out can no longer be selected for billing. The billable report shows the owed share instead of $0. The invoice *emails* still come from the backend functions above, so they still show $0 until those are changed. The Test Lab reproduces this for the single invoice (F04) and for the billable report the Commission page sends (F29). Live System Log L35; what live shows about payouts is L34.

On the copy, a third of recorded payouts (117 of 346) differ from the computed share: 59 are lower and 58 are higher. The page counts what finance paid and marks those "paid *". It does not show any gap as still owed.

## B16. Sales manager role

*Added 2026-12-14 from a review of the role in screens and backend. The owner's decisions are below; each is also in [open-questions.md](open-questions.md) as O25 so it can be corrected if the guess was wrong. The screen side was built on 2026-12-14 with no backend change: Team today (`src/pages/ManagerToday.jsx`), the managers' Leads page, and the "My regions / All regions" switch (`src/lib/managerRegions.js`, `src/lib/managerWork.js`). Its open choices are question O26.*

**Owner decisions (2026-12-14)**

| Decision | What it means for the backend |
|---|---|
| There are two sales managers and they cover for each other. Each sees their own regions by default, with an option to see all regions. | Access rules stay company-wide for sales managers. The region choice is a screen filter, not a lock. No change needed to the read rules. |
| Sales managers have no HR access. | Remove them from the HR records (B16.1). |
| A sales manager may approve and send their own quotes. | No change. Today's rules already allow it. |
| Only finance, admin and sales manager may change payment records. | See B17. |

**How a manager's team is defined today.** By region only: a consultant belongs to a manager when the consultant's `User.region` is in the manager's `User.managed_regions`. Only an admin can set `managed_regions`. On the copy: one manager has Ontario (21 consultants); the other has British Columbia, Alberta, Calgary and Edmonton (13). The employee record also has `manager_name` / `manager_email` ("Reports to" in the staff directory), but nothing on the sales side uses it.

### B16.1 Remove sales manager access to HR records

| Record | Today | Change |
|---|---|---|
| `Employee` (`base44/entities/Employee.jsonc`) | Sales manager can read every employee: address, emergency contacts, manager, onboarding notes | Remove `sales_manager` from the read rule |
| `TimeOffRecord` (`base44/entities/TimeOffRecord.jsonc`) | Sales manager can read everyone's time off, including the reason | Remove `sales_manager` from the read rule |
| `HRDocument` | No access | No change |

**Screens that must change with it** (new UI, `src/`):
- The HR pages (`/hr`, `/hr/staff`, `/hr/documents`, `/hr/installers`, `/hr/compliance`, `/hr/legal`) and `/payroll` have no role check. They are hidden from a sales manager's menu, but typing the address opens them. Checked 2026-12-14 on the local copy: `/hr/staff` opened as a sales manager and showed the full staff directory with Edit, Delete and Add Employee buttons. These pages need a role check.
- The "change the rep on this quote" picker (`src/components/quote/RepAssignPicker.jsx`) lists names from `Employee`. Once managers lose read access it will be empty for them. It should list active consultants from `User` instead.

**Must be checked before release:** any other screen a manager uses that reads `Employee` or `TimeOffRecord`. Leave cover for lead assignment runs in backend functions with service access (`syncTimeOffToRepCapacity`, `syncEmployeeLeaveStatus`), so it is not affected.

### B16.2 Alerts follow the manager's regions

The screen switch decides what a manager *sees*. Alerts are pushed, so they need their own rule. Some alerts are filtered by region today and some go to every sales manager:

| Alert (function) | Who gets it today |
|---|---|
| Quote sold (`notifyQuoteSold`) | Managers whose `managed_regions` include the quote's region; falls back to the manager's own `region`. Every manager if the quote has no region. |
| Approval request (`notifyQuoteApprovalRequest`), paper-signed sale (`notifySoldByUpload`) | Managers whose `managed_regions` include the quote's region. A manager with **no** regions set gets **every** region. |
| Custom line waiting (`notifyAdminCustomLineItemPending`), custom line overdue (`notifyCustomLineItemStaleApproval`) | Every sales manager (and admin). The overdue one also lists a role `estimator` that no user has. |
| New leads not touched (`notifyStaleNewLeads`, daily), untouched-lead summary (`staleLadReminder`, Monday and Friday) | Every sales manager (and admin for the summary) |
| Reopen request (`requestQuoteReactivation`) | Every sales manager |
| Documentation flagged (`notifyDocumentationFlagged`) | Every sales manager, finance and contract admin |
| Lead reassigned (`base44/shared/leadAssignmentAudit.ts`) | Every sales manager |

**Proposed:** one shared helper that picks the managers for a region, used by all of the above. A manager with no regions set gets everything; a record with no region goes to every manager. This matches the screen switch, where "my regions" is the default. **Not yet confirmed by the owner** (open question O25, part 3).

**Small fix found along the way:** `notifyStaleNewLeads` is described as 8am but runs at `0 12 * * *` UTC (7am Eastern in winter, 8am in summer).

### B16.3 Sales managers can change any user's region and stores

`base44/shared/userUpdateGuard.ts` lets a sales manager change `display_name`, `language`, `region`, `assigned_stores` and `assigned_districts` on **any** user, admins included. Changing a consultant's `region` moves them into the other manager's team and changes where their alerts go. Moving a user's stores changes lead routing.

**Decision needed** (O25, part 4): should a manager be able to change these at all, and if so, only for consultants?

### B16.4 Installer price and assignment saves refuse sales managers

`base44/shared/installerScopeWrites.ts` lists sales managers (and scheduling, project managers, data admin, contract admin) as staff allowed to write installer scope data. But `loadScopeWriteContext` only lets `admin` through. Every other role is treated as a subcontractor and gets "No subcontractor company is linked to your account". This affects `saveInstallerPayAllocation`, `saveInstallerScopePrice` and `unassignInstaller`, for every staff role except admin, not only managers. Confirmed by running it 2026-12-14 (Test Lab JS01): admin saved; sales manager, scheduling and project manager got 403 "No subcontractor company is linked to your account".

**Fix:** let the roles in `SCOPE_WRITE_STAFF_ROLES` through before the subcontractor check, with a unit test.

### B16.5 Other sales manager powers to confirm

The review also found these. They are allowed today and nothing has been decided:
- **Marking a job "Sold Paid in Full"** (`updateFinancialFields`, `PAID_IN_FULL_ROLES`), which archives the job. A manager can do this; finance's contract-value correction (`correctContractValue`) does not allow them.
- **Commission deductions and sales targets** for any consultant, including the manager themselves (`CommissionDeduction` create, `SalesTarget` create/update).
- **AI call recordings and transcripts** for the whole company (`getAICallRecordingUrl`, `getAICallListenUrl`, `getAICallDetails`). This is consistent with "can see all regions".
- **Repeat-customer leads from the Outlook inbox** are assigned to whichever manager has had fewer of the last 200 leads (`parseOutlookLeadEmail`), not to the manager of the customer's region.
- **Direct writes to a quote.** The quote's update rule lets a manager write any field, including commission and approval fields, without going through the checked functions. This is the same gap as B3, and it applies to most office roles, not only managers.
- **Approving custom lines (found 2026-12-14).** The Approvals page's Approve button for custom lines has no role check, and the line's approval fields are written straight to the record (`ServiceLineItem.update`, no checked function). On live, a consultant approved custom lines on their own quote (Test Lab QA01, Live System Log L38). Deciding who may approve is the owner's call (open-questions O27); enforcing it needs a server check, because hiding the button is not enough.

### B16.6 Old documentation of the role is wrong

`src/pages/SystemDocumentation.jsx` describes the sales manager as "View-only oversight role… cannot edit leads, quotes or settings", and says "Manages: All Consultants". The code gives them approvals, sending, lead reassignment, quote edits, targets and reopening quotes, and limits their reporting to their regions. The newer procedure (`RoleSOPSalesManager.jsx`) matches the code. The old page should be corrected or removed (screen change).

## B17. Payment fields: only finance, admin and sales manager

*Owner decision 2026-12-14: only finance, admin and sales managers may change payment records.*

**Today:** the payment record (`QuoteReport`, `base44/entities/QuoteReport.jsonc`) can be read, created and updated by **any signed-in account**: consultants, subcontractors, everyone. Admin, data admin, sales manager, finance and contract admin can delete it.

**Why it cannot simply be locked as a whole.** The same record holds fields other roles save as part of their normal work:

| Who | What they write | Where |
|---|---|---|
| Consultant | Site visit date and the other non-payment fields, on every quote save | `src/pages/QuoteBuilder.jsx` (payment fields are already stripped from this save) |
| Consultant | Commission billing (`commission_billed_N`, `_date`, `commission_invoice_url_N`) when they invoice | Commission page and invoice functions |
| Scheduling | Disposal fee | `src/components/scheduling/ScopeSlidePanel.jsx` |
| Calendar (every role that sees payment events: everyone but consultants, subcontractors and contractors included) | "Remove from calendar" on a payment-due event clears that payment's date on the payment record. Payment events cannot be dragged (corrected 2026-12-14; this row said "by dragging"). Same on live. | `src/pages/MasterCalendar.jsx` |
| Finance | Commission paid out (`commission_paid_N`) | `src/components/finance/ConsultantInvoicesPanel.jsx` |
| Admin tools | Deleting reports with stale quotes | `src/pages/StaleQuotes.jsx` |
| Backend functions | Many, with service access (18 functions) | Not affected by access rules |

Locking the whole record would break every consultant's quote save.

**Proposed: a per-field lock.** Only `admin`, `finance` and `sales_manager` may write these fields:
- `payment_1/2/3_amount`, `_date`, `_verified`, `_status`, `_declined_notes`, `_reprocess_date`
- `payment_1_email_sent`, `payment_1_email_sent_at`
- `addon_payment_date`, `addon_payment_verified`
- `commission_paid_1/2/3`

Deleting the record would also be limited to those three roles.

Everything else on the record keeps today's rule. `src/lib/quoteBuilderConstants.js` (`PAYMENT_MILESTONE_FIELDS`) already lists most of these for the quote editor; the two lists should be kept as one.

**Consequences to confirm** (O25, parts 5 and 6):
- Scheduling could no longer move payment dates on the calendar. An earlier review flagged that as risky, so this may be wanted.
- Contract admin could no longer change payments. The code says "contract_admin collects customer payments" (`updateFinancialFields`), and their menu has Payment Summary, Payment Alerts and Overdue Payments. If they record payments, they need to be on the list.
- The read rule stays open to every signed-in account. Reading was not part of the decision, but it means consultants and subcontractors can read every job's payments and commission (already listed under "Found along the way").

**Added 2026-12-14 (owner: "look into why they can all touch the payments"):** two reasons, both in the code.
1. The record's access rule says update: true for everyone (above).
2. The calendar's "Remove from calendar" button has no role check. It is offered on every event the user can see, and every role except consultants sees payment-due events (`ALLOWED_ROLES` and `CONSULTANT_TYPES` in `src/pages/MasterCalendar.jsx`). It writes `payment_N_date: null` and logs nothing. Live System Log L54. On the screens, the button should not be offered on payment events at all (payment dates change only in the payment screens); the server side is the per-field lock above.

**Who verified a payment is not recorded (L53).** `payment_N_verified` is a yes/no box. There is no "verified by" or "verified at" field, and `updateFinancialFields` writes no activity entry, so the quote activity log on live has no payment entries at all. Needed with the lock: `payment_N_verified_by` and `payment_N_verified_at`, stamped by the server (never sent by the screen), plus an activity entry for every verify, unverify, amount or date change.

**"Sold Paid in Full" needs no payments (L55).** `updateFinancialFields` lets admin, finance, contract admin, sales manager and scheduling set the status without looking at the payment record; a direct save lets the job's own consultant set it too (42 of 132 in 180 days on live). 21 of 170 Paid in Full jobs on live do not have all three payments verified (L36), 7 have none. Proposed, owner to confirm (O25 e): the status is set only by the server, and only when all three payments (or the single payment of an add-on) are verified with a date; otherwise refused with which payment is missing. The new UI branch already keeps consultants off it on the screens.

**Must be checked first:** whether Base44 enforces per-field rules (question D12). `Lead.jsonc` already uses one (`assigned_to_email`), but B3 above assumed Base44 rules are per record only. The local server does not enforce per-field rules, so this cannot be tested on the owner's PC. If Base44 does not support them, the payment fields have to go through a function that checks the role, like B3.

---

## B18. A reason for On Hold and Pending, on every path

**Owner decision, 2026-12-14 (open question O29 part 2):** a lead put On Hold or Pending needs a reason, as Lost and No Opportunity already do.

**Built on the new UI branch (screens only):**
- `src/lib/closingReasons.js`: On Hold and Pending added to the statuses that need a reason, with their own reason list (`HOLD_REASONS`, **confirmed by the owner on 2026-12-14**: Customer not ready yet, Waiting on financing, Waiting on Home Depot, Waiting on permits or condo approval, Waiting on product or design choices, Customer away for now, Other).
- The reason goes in the same field as Lost and No Opportunity (`closing_reason_category`, `closing_reason_notes`, `closing_reason_updated_at`). The field now means "the reason for the lead's current status". The Leads table already shows it under the status. No schema change.
- A reason never carries over to another status's list: the reason dialog pre-fills only a reason from the new status's list, and the edit form clears a reason that does not belong to the status picked.
- Existing leads: 111 Pending and 27 On Hold on live, nearly all with no reason. They are left as they are; the reason is asked for the next time someone saves the lead with that status.

**The gap (same as for Lost today):** the rule is in the screens only. These paths set a status with no reason:

| Path | What it writes |
|---|---|
| Home Depot status feed (`hdLeadStatus`) | ONHOLD → On Hold, PENDING → Pending, LOST → Lost, CANCELLED → No Opportunity, all without a reason; Home Depot's reason goes into the notes (Test Lab LM01). Today the feed refuses normal messages (W12), so it has not happened on live yet. |
| Historical import (`importHistoricalLeads`) | Maps "on hold", "hold", "pending" to the statuses, no reason |
| Quote cancellation (`cancelQuote`) | No Opportunity with "Project Cancelled", a reason in no list (Test Lab QA05; the owner chose to leave this as is) |
| A direct save of the Lead record | Any status, any reason or none |

**What is needed:**
1. One server check that refuses a Lead save into Lost, No Opportunity, On Hold or Pending with no `closing_reason_category`. Base44 rules cannot check a field's value against another field, so it must be a function that saves leads, or a Lead update workflow that flags (it cannot refuse) a save without a reason. The shared list must move to `base44/shared/` so the server and the screens use the same one.
2. The Home Depot feed maps Home Depot's reason to a reason code, or uses "Other" with Home Depot's text in `closing_reason_notes`.
3. **Check-back date (owner decision 2026-12-14, built on screens):** a lead put On Hold or Pending must also get a check-back date, or the box "Not sure" ticked; one of the two is required. Two new Lead fields: `hold_check_back_date` (date) and `hold_check_back_unsure` (true/false), added to `base44/entities/Lead.jsonc`. **They must be added to the Lead entity on Base44 before this screen goes live** (as for B1), or the save drops them. Leads with a date still in the future leave Needs attention and sit under a "Check back later" filter; they come back on the date. The Leads table shows "back Dec 25" or "back: not sure" under the status. Same gap as the reason: no server check, and the Home Depot feed and the import set neither field.
4. Optional, owner's call: a separate field for the hold reason, if the history of why a lead was on hold should survive the lead later being lost or sold. Today the next status's reason replaces it. The old reason survives only in the activity title when the status was changed from the lead window ("Status changed: In Progress → On Hold (Waiting on financing)"); the edit form logs no reason.

**Tests:** `tests/closingReasons.test.js` (screens' rule), Test Lab LM01 (Home Depot path), live check `closed_leads_reason` (Lost and No Opportunity only; extend it to On Hold and Pending once leads start getting reasons).

## Decisions still open

These are also in [open-questions.md](open-questions.md), which holds every unanswered question from the new UI work.

1. **B5:** does a lead leave New on any attempt, or only on real contact?
2. **B3:** which route to enforce the quote locks: a dedicated function, or a check inside the existing save.
3. **B6:** a workflow on the Lead record, or the entry added to each function.
4. **B16 / B17:** the sales manager items in open question O25 (alerts by region, user edits, scheduling and contract admin on payments).
5. **B18:** confirm the draft On Hold / Pending reason list, and whether a check-back date is wanted (open question O29).

## Found along the way, not part of the new UI

These are faults in the app as it is today. They are listed here so they are not lost; they belong in the main findings register.

- **Dates shown a day early.** A plain date such as a site visit date is read as midnight UTC and displayed in local time, so it shows the day before in Canada. Fixed on the lead's quote cards only. The quote preview has the same fault.
- **A quote's status is a free dropdown** in the quote editor and on the Quotes list. The editor is manager and admin only on the branch (B3); the list keeps it for consultants on quotes that are not Sold (owner, 2026-12-14).
- **Approving a quote recorded no date.** The Approve button wrote the approval time over `approval_requested_at` and never set `approved_at`: none of the 342 approved quotes on live has an approval date. Fixed on the branch (`src/pages/QuotePreview.jsx`, Test Lab QA06). Existing approved quotes keep the wrong request date; their real request date is lost.
- **Sales numbers disagreed between pages (fixed on the branch, 2026-12-14).** The new Sales area (Overview, Metrics, Reports under one header) now counts sold jobs one way everywhere: the same sold jobs as the dashboard (`lib/useKpiQuotes`: active sold jobs, AFS add-ons folded into their job), amount before tax, sold on `sold_date`, else the customer's signature date (before: the day the quote was written). Two faults found while lining them up: Metrics kept only quotes whose region was spelled exactly like the manager's region ("Ontario"), so GTA and Ottawa jobs were missing (Ontario December on the copy: 14 jobs, $197k before; 17 jobs, $206k after); and a sale date on the 1st was read as the evening before, putting it in the previous month. Metrics now follows the shared "My regions / All regions" switch, matched by province. Reports keeps its own region picker and its own counting; it was not changed.
- **Picking another customer on a quote** changes the region without updating the tax rate. The region dropdown beside it does update it.
- **The scheduling hub's daily briefing** only counts jobs in districts owned by a scheduler whose first name is one of two names written into the code (`src/components/scheduling/tree/SchedulingTreeHub.jsx`), and one staff email is written in to decide who sees all jobs (`src/lib/schedulingVisibility.js`).
- **Open read rules:** payment and commission records are readable by any signed-in account; material orders tied to a quote are readable by any signed-in account; subcontractor accounts can read and update every quote.
- **An unrecognised quote status is "corrected" to Sold on save.** In the quote editor's save (`src/pages/QuoteBuilder.jsx`, "Sanitize status"), a status that is not in the allowed list is replaced with `Sold`. A typo or an old value would turn a quote into a sold one.
- **The monthly loan figure is the total times 0.00899.** `src/lib/quoteUtils.js` works out "Home Depot Project Loan (Monthly)" as 0.899% of the total, with no term or rate stated on the screen. Another panel labels the same figure "Monthly Loan (2.33%)". This is finding M1 in the code review.
- **A consultant's reply to a customer's comment never reaches the customer** (handled on the branch: see B13). Customers can comment on the online quote (`submitPublicQuoteComment`), and those comments appear in the quote's Comments panel beside staff comments. The customer's page (`getPublicQuoteComments`) only shows comments whose author role is `customer` or `consultant`. Staff comments are saved with the staff member's own role, which for a consultant is `user`, so nothing a consultant writes is ever shown to the customer. On live, 63 of 381 quote comments are from customers.
- **The quote activity log is mostly autosaves.** In four weeks of the log, 16,395 of 19,648 entries are "line items saved"; 860 are "duplicate line items blocked". The meaningful events (status changes, approvals, texts sent, sold quote edited) are under a fifth of it.
