# New UI: what it needs from the backend

Branch: `new-ui`. Last updated: 2026-12-13.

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

---

## Decisions still open

These are also in [open-questions.md](open-questions.md), which holds every unanswered question from the new UI work.

1. **B5:** does a lead leave New on any attempt, or only on real contact?
2. **B3:** which route to enforce the quote locks: a dedicated function, or a check inside the existing save.
3. **B6:** a workflow on the Lead record, or the entry added to each function.

## Found along the way, not part of the new UI

These are faults in the app as it is today. They are listed here so they are not lost; they belong in the main findings register.

- **Dates shown a day early.** A plain date such as a site visit date is read as midnight UTC and displayed in local time, so it shows the day before in Canada. Fixed on the lead's quote cards only. The quote preview has the same fault.
- **A quote's status is a free dropdown** in the quote editor. Before B3, a consultant could set Sent, Cancelled or Merged by hand.
- **Picking another customer on a quote** changes the region without updating the tax rate. The region dropdown beside it does update it.
- **The scheduling hub's daily briefing** only counts jobs in districts owned by a scheduler whose first name is one of two names written into the code (`src/components/scheduling/tree/SchedulingTreeHub.jsx`), and one staff email is written in to decide who sees all jobs (`src/lib/schedulingVisibility.js`).
- **Open read rules:** payment and commission records are readable by any signed-in account; material orders tied to a quote are readable by any signed-in account; subcontractor accounts can read and update every quote.
