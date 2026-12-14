# New UI: questions waiting for an answer

Branch: `new-ui`. Last updated: 2026-12-13.

Every question the new UI work has raised that nobody has answered yet. They are grouped by who can answer. Each one says why it matters and what the screens do in the meantime, so nothing is blocked while you ask.

When a question is answered, write the answer and the date in the last column. Backend items are referred to by their ID in [backend-changes.md](backend-changes.md).

## For you to decide

| # | Question | Why it matters | What the new UI does for now | Answer |
|---|---|---|---|---|
| O1 | Should a lead leave "New" on any call attempt, or only when the customer was reached? | Today a voicemail moves the lead to In Progress, so "In Progress" does not mean anyone spoke to the customer. Backend item B5. | Unchanged: any logged call moves it. | |
| O2 | Should "First call" only be filled in when the customer was actually reached? | It is the date the lead counts as qualified from. | Yes: only a call saved as "Spoke to them" fills it in. | |
| O3 | Does leaving a voicemail count as "working the lead"? | It decides whether a lead with three unanswered calls still shows under "needs attention". | Yes: any call, text or email takes the lead off the list for 48 hours. | |
| O4 | Can a consultant change a quote's job type after it has been sent to the customer? | The type drives pricing, the schedule template and revenue reports. | No: after sending, only a sales manager or admin can. | |
| O5 | Should sales managers and admins be able to set a quote's status by hand? | Useful for fixing mistakes, but it lets a status say something that did not happen. | Yes, they can. Consultants cannot. | |
| O6 | Must every quote start from a lead, or are quotes started blank still allowed? | A blank quote has no lead to copy the customer, store or site visit from, so those fields must stay editable on it. | Blank quotes are allowed and keep those fields open until saved. | |
| O7 | Is there a real case for a quote to have a different email, phone or address from its lead (a rental property, a spouse's email)? | Today the two can drift apart, and editing the lead later overwrites the quote. | Unchanged: still editable on the quote. | |
| O8 | Should Job Access (buzz code, lockbox, parking) be hidden until a job is sold, or stay available as a link? | The crew needs it after the sale; the consultant may need the buzz code for the site visit. | A small link on the Customer card until a job is sold, then shown in full. | |
| O9 | When one quote on a lead is sold, what should happen to the others? | They stay open today. For a customer with one project they are leftovers; for a repeat customer they may be new work. | They are dimmed and marked "Not chosen", and an admin can cancel them. Change orders are left alone. | |
| O10 | Are these the right choices for "Came from": Walk-in, Phone, Online, Home Depot, Meta, Referral, Private Lead, Repeat Customer, Other? | It was free text, and 633 of 2,522 leads have nothing in it. Reports by lead source depend on it. | That list, plus whatever value a lead already holds. | |
| O11 | Are the four saved email messages worded the way you want (follow up on the quote, ask for photos, financing options, confirm the site visit)? | They go to customers under the consultant's name. | My wording. The financing one makes no claims. | |
| O12 | Which roles should see each part of the Metrics page (leads, quotes, jobs, finishes, payments, commission)? | Commission and payment figures are sensitive. | Leads: admin, sales manager, data admin, consultant. Quotes: admin, sales manager, consultant. Jobs and finishes: admin, scheduling, operations manager. Payments and commission: admin, finance, contract admin. | |
| O13 | Which of the 13 roles are really in use, and can any be merged (Contractor with Subcontractor, Finance with Contract Admin, Senior PM, Operations Manager)? | Each role needs its own view of the dashboard and menu. | All 13 kept. | |
| O14 | Should the email log be included in the next refresh of the live copy, with addresses and text replaced? | Without it, the email line on every quote card reads "No emails on this quote yet" on the live copy. | Not included. | |
| O18 | Who may mark a quote sold without an online signature (a contract signed on paper, or an admin override), and what must they record? | Today anyone who can open the quote view can upload any file and the quote becomes Sold. Backend item B12. | Flagged for review and notified (built). | **2026-12-13, owner:** any manual upload sale is flagged for review by an admin or sales manager, and they are notified. Still open: should the sale be held until confirmed, and who may upload? |
| O19 | Should ordering materials be held until the first payment is verified? | The purchasing screens sort jobs by "P1 verified", and the materials advisor starts on it, but nothing stops a purchase order being sent for a job whose first payment is not verified. | Unchanged. | |
| O24 | Are these the right waits for the two new Today items? "Book a site visit": a day after the last call, text or email (48 hours if none is logged) with no visit booked and no quote. "Quote written, not sent": 2 days after the newest draft was written, with nothing sent. | Added 2026-12-13. On the live copy, one consultant has 50 open leads: 15 have drafts never sent after the visit (up to 7 drafts each), 3 need a visit booked, and only 4 calls are logged in total. Either quotes and calls happen outside the app, or the work really is waiting. | Uses the waits described. Drafts older than 30 days drop off the list, like every other item, and show as "N drafts never sent" on the lead's line instead. | |
| O23 | The new UI dropped these on purpose. Keep any of them? (1) the WBS tab on the Master Calendar; (2) "Lead created … by" and the lead number in the lead window, and the lead-number range line on Leads; (3) the "Quote created from site visit ✓" badge; (4) the summary number cards on a lead; (5) the author's role tag on comments; (6) consultants' Leads page: the follow-up list with inline Log call / snooze / dismiss (replaced by "Needs you now" and Today). | A check on 2026-12-13 of everything the new UI removed. The ones that were clearly needed are back (see below); these look intentional but nobody has confirmed them. | All six stay removed. Restored on 2026-12-13: Send in the quote editor, Ready to schedule? (More menu), commission override warning, Lock now on signed quotes, office roles' editing of status / date / job type / customer, the reply count clearing from Emails, consultants' Messages link, their old dashboard (job progress), Signed contracts, AI calling, sales profile and Email logs (account menu), Call / Email links and the AI Calls tab on leads (also on phones), and Add note / Materials shopping (Activity → More…). | |
| O22 | When is a customer payment late, and should the app record when a job is completed? | The app stores no due dates and no completion date, so it cannot tell whether the final payment is late. Owner, Dec 13: if we don't know the job is finished it is not late, but a job still open months later was probably not closed properly and must be flagged. On live, 17 sold jobs are like that (Live System Log L37, live check jobs_not_closed). | Late: the deposit 14 days after signing; the start payment once the job start date has passed. The final payment is never late. "Check job": payments still open 3 months after the start, or 4 months after the sale with no start date. Everything else is not due yet. | |
| O21 | Commission payout: must consultants send an invoice before finance pays, and how is each payment's share worked out (fixed 40/40/20, or in proportion to the customer payment amounts)? | The app says consultants "bill" in pay-week windows, but on the copy finance paid 246 commission payments that were never billed in the app. Only 81 were billed and then paid. The invoice emails show $0 because they read the payout field. Backend item B15. | Commission page to show Paid / Billed, waiting for payout / Ready to bill. | |
| O20 | When staff write to the customer from a quote's Comments, should the customer get an email or text saying there is a reply? | Customers write about 1 in 6 quote comments on live, but no staff reply has ever reached them. The new UI's "Message the customer" now shows the reply on the customer's quote page, but they are not told about it. Backend item B13. | Shows on their quote page only; no notice sent. | |
| O17 | When a sold job is cancelled, who must be told, and how fast? Suggested: purchasing (orders to void or return), scheduling (trades booked), finance (payments to refund, commission), the consultant and their sales manager, the project manager, and any subcontractor already sent the scope. | Today nobody is told. Orders already placed are flagged on the purchasing screen and nothing else happens. Backend item B10. | Nothing is sent. | |
| O16 | Should anything wait for the cooling-off period to end: scheduling, ordering materials, paying commission? | A customer can cancel within ten days of signing. Today materials can be ordered the same day. Backend item B11. | Nothing waits. | |
| O15 | Should typed line descriptions on private leads be blanked in the live copy? | One description in the copy mentions a staff member by first name. First names alone inside typed text are not caught. | Kept as they are. | |

## To ask the sales managers and consultants

| # | Question | Why it matters | What the new UI does for now | Answer |
|---|---|---|---|---|
| S1 | When a lead has several quotes, are they usually alternatives for the customer to pick from, phases of one project, or separate jobs? | 391 of 1,267 leads with quotes have more than one. The screen cannot tell them apart. | Shows them as a plain list. | |
| S2 | Is a second site visit normal, and does anyone need to know how many visits a lead has had? | About 1 lead in 16 has had its visit date changed after quoting, and the earlier date was simply overwritten. | Records every change in Activity and shows "Site Visit · 2". | |
| S3 | Does the office make the first call to a lead before the consultant takes over? | Data admins logged 436 of 1,378 calls in three months. If this is the process, the screens should show whose turn it is. | No distinction. | |
| S4 | Why are sold leads the least logged? 100 of 126 sold leads have no call, text or email recorded. | The activity history is meant to be the record of contact. | Nothing: this is a habit, not a screen fault. | |
| S5 | Who should see overdue follow-ups, and should a manager get a list? | 168 follow-up dates passed in three months with none marked done, because there was no way to mark one. | A "Mark done" button on each; overdue ones turn amber on the lead only. | |
| S6 | Is the "Materials Shopping" activity needed? | Nobody used it in three months. | Removed from the new activity bar. | |
| S7 | Is the AI call in use? | The AI Calls tab is hidden for now. | Reached from the "AI call" button in the lead's header. | |
| S8 | A private lead for a large custom job is saved as "Full Kitchen Renovation". Should those use "Home Renos", and who corrects a wrong type? | A $351,659 rebuild is counted as a kitchen in revenue reports. | A "Check type" warning on the quote card. It does not change the type. | |
| S9 | On the Map tab: who plans routes, is "Find Best Appointment" used, and who is the map for? | The Map tab has been analysed but not redesigned. | Unchanged. | |
| S11 | How do 79 of 264 sold quotes come to be sold with no record of the quote being sent: signed in person, on paper, or status set by hand? | It decides whether "sent" can be relied on as a step before "sold". | Nothing depends on it yet. | |
| S13 | When a Home Depot customer cancels, they give notice to Home Depot, not to Tri Coast. How does Tri Coast find out, and how quickly? And how does finance learn that a Home Depot payment was made? | The app only acts on a cancellation when someone at Tri Coast cancels the quote in it, and on a payment when finance ticks it verified. Until then orders and bookings carry on. | Nothing: both are entered by hand. | |
| S12 | Should the SKU be required when a quote is written, or only when the order is placed? | A material line is "incomplete" without one, but only 191 of 1,103 catalogue materials have a SKU. | Unchanged: still required. | |
| S10 | On the Sales page: is the main user a consultant or a manager, is the Daily Briefing used, and should its reports move to the Metrics page? | The Sales page as a whole has not been redesigned; only the lead screen has. | Unchanged, apart from dark mode. | |

## To ask the Base44 developers

| # | Question | Why it matters | Answer |
|---|---|---|---|
| D1 | Does Base44 refuse a record whose `type` is not in the definition's list, or that has a field the definition does not name? | Decides whether the new activity types fail to save on live until the definition is deployed. Backend item B1. | |
| D2 | Do `$in` filters work inside backend functions? | A comment in the code says they are ignored, but other code relies on them. The changed reminder function avoids them to be safe. Backend item B2. | |
| D3 | What process saves almost every lead and quote regularly? 4,369 of 4,428 quotes and 3,872 of 3,878 leads were "updated" within 90 days. | It makes "last updated" useless as a sign that someone worked on a record. | |
| D4 | Is there a job that closes leads untouched for 30 days? A comment names `cleanupStaleLeads`, but no function of that name exists. | The "needs attention" list hides leads older than 30 days on the assumption they are closed automatically. | |
| D5 | How should the quote field locks be enforced on the server: a dedicated function, or a check in the existing save? | Today they are screen-only. Backend item B3. | |
| D6 | For recording site visit changes made by the backend: one automation on the Lead record, or an entry added in each function? | Backend item B6. | |
| D7 | Are the dates-shown-a-day-early fault and the scheduler names written into the code known? | Both are in the app today, outside the new UI. | |
| D8 | Will the payment mismatch be fixed at its cause? The last 45 commits added a report of mismatches but left the function that creates them unchanged. | Raised before the new UI work; still open. | |
| D10 | How often does the Home Depot product search fall back to asking an AI for the SKU and price, and does anything check its answer? | A wrong SKU or price would flow into the quote and the purchase order. | |
| D11 | Is it intended that cancelling any quote sets its lead to "No Opportunity", even when another quote on the lead is sold? | Backend item B10. | |
| D9 | How many users hold each role on live? | The lab's access cannot list users. Needed for O13. | |

## To ask the lawyer

| # | Question | Why it matters | Answer |
|---|---|---|---|
| L3 | What are the real terms of the Home Depot Project Loan (lender, rate, term), and may a monthly payment be shown to customers? | The quote the customer is emailed, and the on-screen quotation, print "per month for 60 months at 8.99% APR" with a figure worked out as the total times 0.00899: $83.19 on a $9,253.57 job, where 60 months at 8.99% would be about $192. An older scope-of-work layout that staff can print uses the total times 0.0233 instead: $215.61 on the same job. The new UI removed the line from the quote editor's summary only. | |
| L2 | Is ten days the right cancellation period for Ontario, Alberta and British Columbia, when does it start, and should the private contract and add-on contracts have one? | Three contracts state ten days; the private and add-on contracts state none. Backend item B11. | |
| L1 | May a consultant's email to a customer say that checking financing offers "doesn't affect your credit score"? | Consultants send a follow-up with that wording today. The saved message in the new UI leaves the claim out. | |

## Checks I still owe (not questions for anyone)

- Whether access details added to a lead after its quote exists reach that quote (backend item B8).
- How the notice function words a team note (backend item B7).
- The lead screen in light mode and at phone width.
