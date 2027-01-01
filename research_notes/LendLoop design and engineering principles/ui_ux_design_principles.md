# UI/UX Design Principles for LendLoop (neighborhood tool-lending web app)

Scope: concrete, sourced UI/UX principles for a minimal Next.js 16 + Tailwind CSS 4 tool-lending app. Screens: public landing page (read-only tools: name + category), All tools, My listings, My requests, Incoming requests, Admin, and a per-loan automation timeline. Research date: 2026-12-30. About 20 tool calls. Some primary sources could not be fetched (noted under Gaps).

---

## 1. Which established heuristics apply most, and how they map to LendLoop screens

### Takeaway
NN/g's 10 heuristics, especially #1 visibility of system status, #3 user control, #5 error prevention, #8 minimalist design and #9 error recovery, plus a few Laws of UX (Jakob's, Hick's, Fitts's, Doherty, Proximity/Common Region, Von Restorff, Peak-End) map almost one-to-one onto LendLoop's request/loan lifecycle and listing forms. Treat them as a review checklist for each screen.

### Cited Findings
- NN/g's 10 heuristics (last reviewed 30 Jan 2024): (1) Visibility of system status: "The design should always keep users informed about what is going on"; (2) Match between system and real world: "speak the users' language"; (3) User control and freedom: "Users often perform actions by mistake"; (4) Consistency and standards: users "should not have to wonder whether different words, situations, or actions mean the same thing"; (5) Error prevention: "the best designs carefully prevent problems from occurring in the first place"; (6) Recognition rather than recall; (7) Flexibility and efficiency; (8) Aesthetic and minimalist design: "Interfaces should not contain information that is irrelevant or rarely needed"; (9) Help users recognize, diagnose and recover from errors: "plain language (no error codes)"; (10) Help and documentation: "best if the system doesn't need any additional explanation" — [NN/g, 10 Usability Heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/)
- Laws of UX definitions — [lawsofux.com](https://lawsofux.com/):
  - Jakob's Law: "users prefer your site to work the same way as all the other sites they already know."
  - Hick's Law: "The time it takes to make a decision increases with the number and complexity of choices."
  - Fitts's Law: "The time to acquire a target is a function of the distance to and size of the target."
  - Doherty Threshold: "Productivity soars when a computer and its users interact at a pace (<400ms)."
  - Law of Common Region: elements "sharing an area with a clearly defined boundary" are perceived as grouped. Law of Proximity: near objects "tend to be grouped together."
  - Von Restorff Effect: "the one that differs from the rest is most likely to be remembered."
  - Peak-End Rule: "People judge an experience largely based on how they felt at its peak and at its end."
  - Tesler's Law: "for any system there is a certain amount of complexity which cannot be reduced."
  - Aesthetic-Usability Effect: "Users often perceive aesthetically pleasing design as design that's more usable."
  - Zeigarnik Effect: "People remember uncompleted or interrupted tasks better than completed tasks."
  - Postel's Law: "Be liberal in what you accept, and conservative in what you send."

### Inferences
Mapping of heuristics to screens. These are my design recommendations, derived from the sources above.
- **#1 Visibility of status → every loan row**: show a text status badge (Pending / Approved / Declined / Cancelled / Returned / Overdue) plus an availability badge on each tool card ("Available" / "On loan"). The per-loan activity timeline is the strongest #1 feature, so make it visible and readable.
- **#2 Real-world language**: use lending words ("Ask to borrow", "Approve", "Decline", "Mark as returned") rather than CRUD/system words ("Create loan", "Update status"). Use "Request sent" instead of "Loan created (pending)".
- **#3 User control**: let borrowers **Cancel request** while it is pending. Give listings an Edit action. Use undo for reversible, low-stakes actions (see §4).
- **#5 Error prevention**:
  - Disable or hide "Ask to borrow" on your own tools and on tools already on loan, with the reason shown as text ("On loan until 12 Jan").
  - Prevent duplicate pending requests for the same tool.
  - Constrain dates (end ≥ start, start ≥ today).
- **#6 Recognition over recall**: show category as selectable chips, not free text. Show the tool name and borrower in every request row so users don't need to remember IDs.
- **#8 Minimalism**:
  - The public landing shows only name + category (already required). Signed-in cards show name, category, condition and status. Put the description and timeline on the detail view.
- **Hick's Law**: about 6–10 categories at most, shown as one row of filter chips. One primary action per card.
- **Fitts's Law / target size**: give primary actions (Approve, Ask to borrow) full-height buttons ≥ 40px on mobile. Never put Approve/Decline as tiny adjacent icons.
- **Jakob's Law**: use the conventional layout: top nav with logo left and account right, card grid for browse, and a table/list for admin.
- **Common Region / Proximity**: each request is one bordered card or row containing tool, counter-party, dates, status and actions.
- **Von Restorff**: reserve one accent (amber/red) for Overdue so it stands out among neutral rows. Overusing accent colour destroys the effect.
- **Peak-End**: the end of a loan ("Returned. Thanks for lending, Ana!") is a positive peak worth a small confirmation, not just a silent status flip.
- **Doherty Threshold**: use optimistic UI for approve/decline (React `useOptimistic` / Server Actions) so feedback lands in under 400ms.
- **Zeigarnik**: an "Incoming requests (2)" count badge in the nav keeps pending decisions top of mind for lenders.

### Gaps
- Refactoring UI (Wathan & Schoger) was not fetched. Its visual-hierarchy advice is paywalled and only practitioner knowledge is available. Uncited points from it (e.g. "de-emphasize secondary info with lighter colour rather than smaller size", "start with too much whitespace") should be treated as unverified practitioner guidance.

---

## 2. Peer-to-peer sharing / lending UX: trust, request flows, availability, reminders, social friction

### Takeaway
Trust is the main barrier to neighbor lending. Research finds that reputation signals measurably raise trust between dissimilar strangers but can carry bias. Platforms such as Fat Llama separate "verified" from "endorsed". Late-return research from libraries shows that friendly reminders and community framing beat punitive mechanisms. For LendLoop this means:
- an admin-granted "Trusted Lender" badge with a clear meaning;
- a lender-approval request flow;
- contact details shown only after approval;
- polite, non-shaming overdue reminders.

### Cited Findings
- Cornell Tech research on local-community lending (the "IRE" study) asks "What would it take for you to lend something valuable to a stranger?" and probes how anonymity affects exchange — [Cornell Tech, sharebox/local communities paper](https://s.tech.cornell.edu/assets/papers/sharebox-local-communities.pdf) (search-snippet level only; full text timed out)
- The TAMIES paper (Cornell Tech) studies adoption barriers for Peerby- and Neighborgoods-style platforms. "To more deeply understand the role of trust on willingness to lend, we analyzed results from a survey with 195 respondents." — [Cornell Tech, TAMIES paper](https://s.tech.cornell.edu/assets/papers/tamies.pdf) (snippet only; full text timed out)
- An experiment using an interpersonal investment game found "reputation systems can significantly increase the trust between dissimilar users" (i.e., reputation can offset homophily) — [PMC5603987](https://pmc.ncbi.nlm.nih.gov/articles/PMC5603987) (snippet via search; page blocked by CAPTCHA on fetch)
- In P2P carsharing, "peer-ratings have also been criticized for various biases"; a design case study (16 pre-study interviews plus a prototype) compared algorithm-based scores with peer ratings for building trust — [Springer, CSCW journal 2022](https://link.springer.com/article/10.1007/s10606-022-09461-4) (snippet)
- A qualitative study with Swiss industry partners distinguishes "interpersonal trust in the community" from "systems trust" in a local sharing community — [search result, pc.inf.usi.ch](https://pc.inf.usi.ch/wp-content/cache/mendeley-file-cache/4d374580-94f5-3324-a2c3-910662aac377.pdf) (snippet)
- Fat Llama (P2P rental) runs a two-step verification (document upload, then algorithmic checks). It states explicitly that passing verification is not an endorsement of any borrower or lender, nor a guarantee of identity. It offers separate Borrower and Lender guarantees — [Fat Llama FAQ: how verification works](https://faq.fatllama.com/en/articles/10385317-how-does-verification-work); [Fat Llama: Platform Security & Guarantees](https://faq.fatllama.com/en/collections/11454401-platform-security-guarantees)
- In P2P finance contexts, trust rises with a strong verifiable online presence, connections to reputable organizations, or endorsements from known entities — [Fingerprint blog, Jan 2024](https://fingerprint.com/blog/assessing-trust-p2p-lending-platforms/) (analogy, not peer item rental)
- Libraries moving away from late fines (evidence on return etiquette):
  - Leeds suspends borrowing rights until the item returns and sends "several reminders" — [Univ. of Leeds Library](https://library.leeds.ac.uk/news/article/1000/library/222/overdue-library-fines-scrapped)
  - Otago describes blocking the account until return as "more equitable, less punitive" — [Univ. of Otago](https://www.otago.ac.nz/news/newsroom/library-scrapping-fines-for-late-books)
  - UNC found fines "not a very effective deterrent" except at discouraging borrowing or returning at all — [UNC Libraries](https://library.unc.edu/?p=56682)
  - An industry white paper cites Denver: after going fine-free in 2019, a 17% increase in lost items returned, with on-time returns steady — [Innovative Interfaces (III) white paper](https://www.iii.com/wp-content/uploads/2020/07/WP_Fine-Free-Final.pdf)
- Brooklyn Public Library ran behavioral experiments with a University of Virginia lab, including messaging that emphasized community benefit — [Next City](https://nextcity.org/urbanist-news/entry/the-brooklyn-public-library-knows-how-to-get-books-back-without-fines) (snippet only; full article returned 403, so no result numbers were obtained)

### Inferences
- **Trusted Lender badge**:
  - Show it as a small, consistent badge (icon + text "Trusted Lender") next to the lender's display name on cards and request rows, never colour or icon alone.
  - Give it a tooltip or one-line explainer: "Verified by a LendLoop admin for reliable lending." Follow Fat Llama's lead and be honest about what it does and does not guarantee.
  - Because only admins grant it, it is not a peer rating. That avoids the rating-bias problem the carsharing study raises.
  - Show it only to signed-in users, since the public landing has no owner details.
- **Request/approval flow** (lender-approval model, as on Fat Llama and Peerby):
  - Borrower picks dates and adds an optional short message ("Need it Saturday for a fence") on the tool detail page, then clicks "Ask to borrow".
  - Show a confirmation state: "Request sent to Ana. You'll see her answer in My requests."
  - The lender sees the request in Incoming requests with Approve / Decline. Decline should not require a reason; offer optional quick reasons ("Not available those dates").
  - On approval, both parties see contact/pickup info.
  - The lender clicks "Mark as returned" to close the loan.
- **Reducing social friction**:
  - Neutral system wording so neither party feels personally rejected: "Ana can't lend this right now" rather than "Ana declined you".
  - Let borrowers cancel without explanation. Pre-filled message templates lower the effort of asking.
  - Suggest alternatives after a decline ("2 other drills available").
- **Availability/date range**:
  - For a ~30-hour build, show availability as a status ("Available" / "On loan · due 12 Jan") plus a native date-range input (two `<input type="date">` fields labelled "From" and "Until"). A full calendar widget is likely unnecessary.
  - Validate overlap with approved loans server-side and show a clear inline error.
- **Return etiquette**:
  - Send a reminder before the due date ("Reminder: the drill is due back to Ana tomorrow"), then a gentle overdue notice with community framing ("Ana and neighbours are counting on it").
  - Escalate to admin visibility rather than penalties. The library evidence argues against punitive mechanisms; if any restriction is used, block new requests while an item is overdue (the library model).

### Gaps
- Full text of the Cornell IRE/TAMIES papers and the PMC reputation experiment could not be retrieved (timeouts/CAPTCHA). Their specific quantitative findings (e.g., % willing to lend, effect sizes) are therefore not reported.
- I found no primary sources on Peerby, Nextdoor or Buy Nothing request/decline UX, and no case studies of tool-library software UX (e.g., myTurn, Lend Engine). The recommendations above extrapolate from Fat Llama plus general principles.
- No controlled study on reminder wording for P2P item returns was found; the library evidence is institutional reporting.

---

## 3. Status design: badges, timelines, relative vs absolute timestamps, overdue emphasis

### Takeaway
Use non-interactive, sentence-case tags with light background and dark text. Pair colour with text (WCAG 1.4.1), keep the number of statuses small, and use the same colour per status everywhere. Overdue is the only "loud" state. The activity timeline should be a semantic list with relative time and the absolute time available.

### Cited Findings
- GOV.UK tag guidance — [GOV.UK Design System – Tag](https://design-system.service.gov.uk/components/tag/):
  - Use a tag "when something can have more than one status and the user benefits from knowing which one applies."
  - Use adjectives ("Completed", "Active") rather than verbs, since verbs suggest clickability.
  - "Do not make a tag interactive by making it into a link or button."
  - "Do not use colour alone to convey information"; keep colours consistent across places.
  - Start with the fewest statuses and add more only if research shows a need.
  - Example palette: red "Urgent", blue "New", green "Finished", yellow "Waiting on", grey for inactive; orange "Declined", red "Rejected".
  - Tags moved to sentence case because uppercase was harder to read, and to lighter backgrounds with darker text because users mistook dark tags for buttons (v5.0.0, Dec 2023). Colours were refreshed in Feb 2026 (v6.0.0).
- WCAG 2.2 SC 1.4.1 Use of Color (A): "Color is not used as the only visual means of conveying information, indicating an action, prompting a response, or distinguishing a visual element." — [W3C WCAG 2.2](https://www.w3.org/TR/WCAG22/)
- WCAG 2.2 SC 1.4.3 Contrast (Minimum) (AA): text contrast at least 4.5:1 (3:1 for large text). SC 1.4.11 Non-text Contrast (AA): UI components and graphical objects at least 3:1 against adjacent colours — [W3C WCAG 2.2](https://www.w3.org/TR/WCAG22/)
- NN/g heuristic #1: keep users informed "about what is going on" — [NN/g](https://www.nngroup.com/articles/ten-usability-heuristics/)

### Inferences
- **Status → tag mapping** (light bg / dark text, sentence case, consistent everywhere):

  | Status | Colour |
  |---|---|
  | Pending | yellow/amber ("Waiting for Ana") |
  | Approved | blue or green ("Approved · pick up by 3 Jan") |
  | Declined | grey (neutral, not red, to avoid shame) |
  | Cancelled | grey |
  | Returned | green |
  | Overdue | red/orange |

  Overdue is derived: it applies when a loan is approved, past its due date and not returned. Show it as a separate tag or replace "Approved" with "Overdue · 2 days".
- **Overdue without shaming**:
  - Emphasise the item and the date ("Due 2 days ago"), not the person.
  - Don't show overdue status to third parties. Only the lender, the borrower and admin see it.
  - Give a constructive action: "Mark as returned" for the lender, "Message Ana" for the borrower.
- **Timeline**:
  - Render as an `<ol>` with each event as an `<li>` containing an icon (decorative, `aria-hidden`), text ("Reminder sent", "Reminder failed — retrying"), and a `<time datetime="2026-12-28T09:00Z" title="28 Dec 2026, 09:00">2 days ago</time>`.
  - Relative time aids scanning recent events. Absolute time is needed for due dates and audit/admin views. Use absolute dates for due dates ("Due Sat 3 Jan"), relative for activity.
  - Show failure events ("Reminder failed") with a warning icon + text and what happens next. That covers heuristics #1 and #9.
- Use `Intl.RelativeTimeFormat` / `Intl.DateTimeFormat` for locale-correct strings, and avoid hydration mismatches in Next.js by rendering relative times consistently (e.g., compute on the server with a fixed "now", or render client-side only). This is an engineering inference.

### Gaps
- I did not fetch an NN/g article specifically on relative vs absolute timestamps. The guidance above is practitioner inference.

---

## 4. Empty, loading, error states; inline validation; confirmation vs undo

### Takeaway
Every list (All tools, My listings, My requests, Incoming, Admin loans) needs a purpose-explaining empty state with a CTA. Use skeletons only for full-page loads over about 1s. Follow GOV.UK's error message rules (specific, plain, never clear fields, error summary). Reserve confirmation dialogs with outcome-named buttons for genuinely destructive actions (delete listing, admin remove); prefer undo or simple reversibility elsewhere.

### Cited Findings
- **Empty states**: "Don't leave empty states blank by default." Communicate system status (don't show "No records" while still loading), use the empty state to teach what the area is for, and provide direct pathways/CTAs (e.g., a "Create" button) — [NN/g, Designing Empty States](https://www.nngroup.com/articles/empty-state-interface-design/)
- **Loading** — [NN/g, Skeleton Screens 101](https://www.nngroup.com/articles/skeleton-screens/) (pub. 4 Jun 2023, reviewed 2 Sep 2026):
  - Under 1s: no indicator. About 2–10s: spinners or skeletons. Over 10s: progress bar.
  - Skeleton screens suit full-page loads; spinners suit a single module.
  - Animated shimmer "can be distracting or cause accessibility problems". Frame-display skeletons (header/footer only) are not recommended.
  - Skeletons "do not replace performance optimization."
- **Error messages** — [GOV.UK Design System – Error message](https://design-system.service.gov.uk/components/error-message/):
  - Show the error next to the field, after the label/hint, with a red border. Summarise all errors at the top in an error summary.
  - "Explain what went wrong and how to fix it", reusing the label's wording ("Enter your first name"). Use the same message inline and in the summary.
  - Don't clear any fields. Add a visually hidden "Error:" prefix for screen readers.
  - Avoid "please", "sorry", "valid/invalid", "oops", "forbidden", "you forgot", and generic messages like "An error occurred" or "This field is required."
  - Don't use error messages for service failures or permissions; use separate pages.
- **Confirmation dialogs** — [NN/g, Confirmation Dialogs](https://www.nngroup.com/articles/confirmation-dialog/):
  - Use them for serious, especially irreversible, consequences, but undo is still preferred. Don't confirm routine actions, because frequent warnings train users to click through.
  - Be specific: restate the action and name the object. Use outcome buttons ("Delete file" / "Keep file") instead of Yes/No, and avoid a default "Yes".
  - Reserve type-to-confirm (e.g., MailChimp's "DELETE") for the rarest, most dangerous cases.
- WCAG 2.2 SC 3.3.1 Error Identification (A): "the item that is in error is identified and the error is described to the user in text." SC 3.3.3 Error Suggestion (AA): suggestions are provided "unless it would jeopardize the security or purpose of the content." — [W3C WCAG 2.2](https://www.w3.org/TR/WCAG22/)

### Inferences
- **Empty-state copy** (one sentence + CTA each):
  - All tools (filtered): "No garden tools yet. [Clear filter]"
  - All tools (none at all): "No tools listed yet. Be the first — [List a tool]"
  - My listings: "You haven't listed anything. Lending a tool takes 30 seconds. [List a tool]"
  - My requests: "You haven't asked to borrow anything yet. [Browse tools]"
  - Incoming requests: "No requests right now. We'll show them here when neighbours ask." (No CTA needed; maybe link to My listings.)
  - Admin loans: "No loans yet."
- **Loading in Next.js**: use `loading.tsx` per route with a static (non-shimmering, or `motion-safe:animate-pulse`) skeleton of the card grid. Use pending button states (`useFormStatus`) for Server Actions, with the button disabled and its label changed to "Approving…".
- **Forms (create/edit listing)**:
  - Fields: Name (required), Category (select/radio), Condition (radio: New / Good / Fair / Worn), Description (textarea with character counter).
  - Validate on submit and on blur for touched fields, not on every keystroke. Server-side validation (Zod) must mirror the client.
  - Message examples: "Enter a tool name", "Choose a category", "Description must be 300 characters or fewer".
- **Destructive actions**:
  - *Delete listing* (irreversible) → dialog "Delete 'Bosch drill'? Any pending requests will be cancelled." with buttons [Delete listing] [Keep listing]. Block or warn if the tool is currently on loan.
  - *Admin remove listing* → same pattern with the owner named.
  - *Decline request / Cancel request* → no dialog; show a toast with **Undo** for a few seconds, or allow re-request.
  - *Mark as returned* → no dialog, but give a toast with Undo, since accidental taps are plausible on mobile.
  - *Approve* → no dialog; optimistic update.

### Gaps
- No primary source fetched on inline validation timing (on blur vs on submit). The recommendation reflects common practice (e.g., GOV.UK validates on submit), not a fetched citation.

---

## 5. Accessibility: WCAG 2.2 AA essentials and dialog focus management

### Takeaway
WCAG 2.2 (W3C Recommendation, 12 Dec 2024 edition) is the target. The criteria most relevant here: 1.4.1/1.4.3/1.4.11 (colour and contrast), 2.4.7 and 2.4.11 (focus visible and not obscured), 2.5.8 (24×24px targets), 3.3.1/3.3.3 (errors), 4.1.2 (names/roles), 4.1.3 (status messages via live regions), 3.3.8 (accessible authentication). Dialogs must follow the APG modal pattern: focus in, trap, Esc, return focus, and least-destructive initial focus for delete confirmations.

### Cited Findings
- WCAG 2.2 Recommendation dated 12 December 2024 — [W3C WCAG 2.2](https://www.w3.org/TR/WCAG22/)
- 2.4.7 Focus Visible (AA): "Any keyboard operable user interface has a mode of operation where the keyboard focus indicator is visible." — [W3C WCAG 2.2](https://www.w3.org/TR/WCAG22/)
- 2.4.11 Focus Not Obscured (Minimum) (AA, new in 2.2): "When a user interface component receives keyboard focus, the component is not entirely hidden due to author-created content." — [W3C WCAG 2.2](https://www.w3.org/TR/WCAG22/)
- 2.5.8 Target Size (Minimum) (AA, new in 2.2): "The size of the target for pointer inputs is at least 24 by 24 CSS pixels" — [W3C WCAG 2.2](https://www.w3.org/TR/WCAG22/)
  - Exceptions: Spacing (undersized targets spaced so that a 24px circle on each doesn't intersect others); Equivalent (the same function is available via another conforming control); Inline (the target is in a sentence); User Agent Control; Essential.
- 3.3.1 Error Identification and 3.3.3 Error Suggestion (see §4) — [W3C WCAG 2.2](https://www.w3.org/TR/WCAG22/)
- 3.3.7 Redundant Entry (A, new in 2.2): information previously entered by the user that's needed again in the same process must be auto-populated or selectable. 3.3.8 Accessible Authentication (Minimum) (AA, new in 2.2): no cognitive function test (e.g., memorising a password, solving a puzzle) at any authentication step unless an alternative or mechanism is provided. 3.2.6 Consistent Help (A, new in 2.2): help mechanisms appear in the same relative order across pages — [W3C WCAG 2.2](https://www.w3.org/TR/WCAG22/) (criteria texts partially quoted via fetch; summarised here)
- 4.1.2 Name, Role, Value: the "name and role can be programmatically determined" for all UI components. 4.1.3 Status Messages (AA): status messages "can be programmatically determined through role or properties such that they can be presented to the user" without receiving focus — [W3C WCAG 2.2](https://www.w3.org/TR/WCAG22/)
- WAI-ARIA APG Modal Dialog pattern — [W3C WAI-ARIA APG – Dialog (Modal)](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/):
  - On open, focus moves inside (generally the first focusable element). For irreversible actions like deleting data, focus the least destructive action.
  - Tab/Shift+Tab cycle within the dialog. Esc closes it.
  - On close, focus returns to the invoking element, or to a logical alternative if that element no longer exists (e.g., the deleted card).
  - Use `role="dialog"` with an accessible name via `aria-labelledby` pointing to the visible title. `aria-describedby` is optional. Set `aria-modal="true"` only if outside content is truly inert. Brief interrupting confirmations can use `alertdialog`.

### Inferences
- **Native `<dialog>` with `showModal()`** gives inertness of background content, Esc handling and top-layer rendering. Still set initial focus to "Keep listing"/"Cancel" for deletes and return focus manually if the trigger was removed (e.g., focus the list heading after deletion). The APG page itself does not mention `<dialog>`; this relies on browser behaviour knowledge.
- **Status messages (4.1.3)**:
  - A single polite live region (`role="status"`) in the root layout for toasts such as "Request sent", "Listing saved" and "Loan marked as returned".
  - `role="alert"` only for failures ("Couldn't approve request. Try again.").
  - Filter result counts ("12 tools") in a `role="status"` element so screen-reader users hear the filter effect.
- **Focus**:
  - Never remove outlines. Use Tailwind `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[--color-accent]` with ≥3:1 contrast.
  - With a sticky header, add `scroll-padding-top` so focused elements aren't hidden (2.4.11).
- **Targets**: give buttons min height 40–44px (exceeds 24px). Filter chips ≥ 32px tall with gaps. Icon-only buttons (edit/delete on listing cards) need `aria-label="Edit Bosch drill"` including the item name (4.1.2), and should ideally show text labels anyway.
- **Forms**:
  - Use `<label for>` on every input and `aria-describedby` linking hint + error text, `aria-invalid="true"` on errored fields.
  - Group the condition radios in `<fieldset><legend>`.
  - On submit failure, move focus to the error summary (GOV.UK pattern).
- **Date input**: native `<input type="date">` is the pragmatic accessible choice for From/Until. Avoid custom calendar grids unless following the APG date-picker dialog pattern (not fetched; see gaps).
- **Authentication (3.3.8)**: a passkey, OAuth ("Sign in with Google/GitHub") or magic-link sign-in satisfies the criterion. If using a password, allow paste and password managers.
- **Colour**: status tags carry text (1.4.1). Check tag text-on-tint contrast ≥ 4.5:1 in both light and dark themes.
- **Motion**: respect `prefers-reduced-motion` (Tailwind `motion-safe:` / `motion-reduce:`) for skeleton pulse and toasts.

### Gaps
- The APG date-picker dialog pattern and the "Understanding 2.5.8" document were not fetched; exact spacing-exception wording beyond the first clause was truncated in fetch output.
- No current (2026) data on screen-reader support for native `<input type="date">` was retrieved.

---

## 6. Privacy-by-design UX

### Takeaway
Show the minimum: public visitors see tool name + category only; signed-in users see lender display name (first name + neighbourhood) and badge; contact details and pickup info appear only to the two parties after approval. Tell users plainly what notifications are sent and when.

### Cited Findings
- NN/g heuristic #8: interfaces "should not contain information that is irrelevant or rarely needed" — [NN/g](https://www.nngroup.com/articles/ten-usability-heuristics/)
- Cornell Tech local-lending research explicitly probes the effect of anonymity on exchange between neighbours, indicating identity disclosure is a design variable affecting willingness to lend — [Cornell Tech paper](https://s.tech.cornell.edu/assets/papers/sharebox-local-communities.pdf) (snippet only)
- Fat Llama asks users for verification but states verification is not an endorsement or guarantee of identity, which shows honest communication about what platform signals mean — [Fat Llama FAQ](https://faq.fatllama.com/en/articles/10385317-how-does-verification-work)

### Inferences
- **Progressive disclosure of identity by state**:

  | Viewer | What they see |
  |---|---|
  | Anonymous | tool name + category + availability (no owner) |
  | Signed-in | owner first name + Trusted Lender badge |
  | Requester | their own request + the owner's first name |
  | After approval | email/phone/pickup note visible to both parties, with a line "Shared because Ana approved your request" |
  | After return/decline | contact details hidden again (or kept in a read-only history) |

- **Enforce on the server**: the data layer must not send owner fields in public responses; hiding them in the UI is not enough. This is an engineering inference aligned with clean architecture.
- **Notification transparency**: in settings or the request confirmation, state what is sent: "We'll email you when Ana responds, and remind you 1 day before the due date. That's it." The timeline itself acts as an audit log of automated messages.
- **Admin views**: show only what admins need (loan list, user display names, status) and avoid exposing contact info in admin tables unless required.

### Gaps
- No specific primary source (e.g., ICO / GDPR privacy-by-design UX guidance or Nextdoor/Buy Nothing privacy UX) was fetched. The recommendations are inferences from minimalism and data-minimisation norms.

---

## 7. Minimal visual design system with Tailwind CSS v4

### Takeaway
Define a small token set in `@theme`: neutral scale, one brand accent, semantic status colours, a font, radii and maybe a breakpoint override. Optionally replace the default colour namespace so only on-system colours exist. Use `@theme inline` for semantic aliases that point at CSS variables switched in dark mode, and `@custom-variant dark` for a user toggle. Layout is mobile-first: card grid for browsing, list/table for requests and admin, chip row for category filters.

### Cited Findings
- Tailwind v4 tokens are CSS variables declared in `@theme`; each namespace generates utilities — `--color-*` → `bg-*/text-*`, `--font-*`, `--text-*`, `--font-weight-*`, `--spacing-*`, `--radius-*`, `--shadow-*`, `--breakpoint-*` (variants), `--container-*`, `--ease-*`, `--animate-*`. They are also emitted as `:root` CSS variables usable via `var()` — [Tailwind CSS docs – Theme variables](https://tailwindcss.com/docs/theme)
- To replace a namespace, set `--color-*: initial;` then define your own. Use `@theme inline` when a token references another variable, so utilities use the value rather than a reference. Use `:root` for plain variables that shouldn't create utilities — [Tailwind CSS docs – Theme variables](https://tailwindcss.com/docs/theme)
- Dark mode — [Tailwind CSS docs – Dark mode](https://tailwindcss.com/docs/dark-mode):
  - Defaults to `prefers-color-scheme` via the `dark:` variant.
  - Manual toggling: `@custom-variant dark (&:where(.dark, .dark *));` or a `data-theme` variant.
  - Three-way light/dark/system toggle via `localStorage` + `matchMedia`, run inline in `<head>` to avoid flash.
- Aesthetic-Usability Effect: attractive design is perceived as more usable — [lawsofux.com](https://lawsofux.com/)

### Inferences
- **Suggested `globals.css` skeleton** (illustrative):
  ```css
  @import "tailwindcss";
  @custom-variant dark (&:where(.dark, .dark *));

  :root {
    --bg: oklch(0.99 0 0); --surface: oklch(1 0 0); --fg: oklch(0.21 0.01 260);
    --muted: oklch(0.55 0.01 260); --border: oklch(0.92 0.005 260);
    --accent: oklch(0.55 0.14 160); /* leafy green = "sharing" */
  }
  .dark {
    --bg: oklch(0.16 0.01 260); --surface: oklch(0.2 0.01 260); --fg: oklch(0.96 0 0);
    --muted: oklch(0.7 0.01 260); --border: oklch(0.3 0.01 260);
    --accent: oklch(0.72 0.14 160);
  }
  @theme inline {
    --color-bg: var(--bg); --color-surface: var(--surface); --color-fg: var(--fg);
    --color-muted: var(--muted); --color-border: var(--border); --color-accent: var(--accent);
    --font-sans: var(--font-inter), ui-sans-serif, system-ui, sans-serif; /* next/font */
  }
  @theme {
    --radius-card: 0.75rem;
  }
  ```
- **Status colours**: keep Tailwind's default palette rather than replacing `--color-*`, which is too costly for 30h. Restrict usage to: amber (pending), sky/blue (approved), emerald (returned), red (overdue), zinc (declined/cancelled). Tags use `bg-{c}-50 text-{c}-800 ring-1 ring-{c}-600/20` in light and `dark:bg-{c}-400/10 dark:text-{c}-300` in dark. Verify 4.5:1 contrast.
- **Typography**:
  - One sans family, 4–5 sizes: `text-sm` meta, `text-base` body, `text-lg` card titles, `text-2xl` page titles, optional `text-4xl` landing hero.
  - Two weights (400/600). Muted colour for secondary info (category, dates) instead of more sizes.
- **Spacing**: stick to Tailwind's 4px-based scale. Use generous whitespace (`gap-4`/`gap-6`, `p-4`/`p-6` cards) and `max-w-5xl mx-auto px-4` page container.
- **Layout and components**:
  - Mobile-first. Tool grid `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`.
  - Requests as stacked cards on mobile and rows on desktop.
  - Admin "all loans" as a real `<table>` with `<caption>`/`<th scope>`. Tables beat cards for dense, comparable, sortable data; cards beat tables for browsing heterogeneous items.
- **Category filter**:
  - A horizontally scrollable row of toggle chips ("All", "Garden", "Power tools", "Hand tools", "Ladders", "Cleaning"…) built as buttons with `aria-pressed`, or as links that set `?category=` so filters are shareable and back-button friendly (Next.js `searchParams`).
  - Add an "Available only" toggle and show a result count.
- **Nav**: logo left; links (Browse, My listings, My requests, Incoming (n), Admin if role) and account menu right. On mobile, use a simple menu or bottom tab bar.
- **Landing page**:
  - Hero with the tagline "Borrow what you need. Lend what you don't." and one primary CTA "Sign in to lend or borrow".
  - Then a read-only grid of available tools (name + category tag) to prove the inventory exists.

### Gaps
- Refactoring UI content was not fetched (paywalled), so specific Refactoring UI rules are not cited.
- No authoritative source on "cards vs tables" was fetched. That guidance is an inference.

---

## 8. Notification / reminder content design (tone, timing, frequency)

### Takeaway
Few, predictable, friendly reminders work best: one before the due date, one on or after it, then escalate to a human or admin view rather than repeating. The library evidence favours reminders and community framing over punishment. Every automated send (and failure) should appear in the loan's timeline.

### Cited Findings
- University libraries replacing fines rely on "several reminders" and suspension of borrowing until return — [Univ. of Leeds](https://library.leeds.ac.uk/news/article/1000/library/222/overdue-library-fines-scrapped)
- Liverpool charges a lost-book fee only after several reminders, and students can check their borrowing status in the app — [Univ. of Liverpool](https://news.liverpool.ac.uk/2022/12/15/your-library-all-late-return-fines-removed/)
- Fines found "not a very effective deterrent" except in discouraging borrowing or returning — [UNC Libraries](https://library.unc.edu/?p=56682)
- Denver: 17% more lost items returned after going fine-free, with on-time returns steady — [III white paper](https://www.iii.com/wp-content/uploads/2020/07/WP_Fine-Free-Final.pdf)
- Brooklyn Public Library tested community-benefit messaging with a UVA behavioural lab — [Next City](https://nextcity.org/urbanist-news/entry/the-brooklyn-public-library-knows-how-to-get-books-back-without-fines) (snippet)
- GOV.UK content rules (from error messages, applicable to tone): avoid blamey words ("you forgot", "illegal"), avoid "oops", be specific and plain — [GOV.UK Design System](https://design-system.service.gov.uk/components/error-message/)

### Inferences
- **Cadence** (LendLoop default):
  - Request created → lender notified once.
  - Approved/declined → borrower notified once.
  - Reminder 24h before due.
  - Reminder on the due date (or the morning after).
  - Then at most one more at +3 days, after which the loan is flagged "Overdue" to the lender and admin with no further automated borrower nagging. No daily spam.
- **Batching**: if a lender has several pending requests, send a single digest rather than one per request (anti-fatigue).
- **Tone examples**:
  - Pre-due: "Hi Sam — just a heads-up: Ana's cordless drill is due back tomorrow (Sat 3 Jan). Thanks for borrowing responsibly!"
  - Overdue: "The cordless drill was due back on 3 Jan. Ana and other neighbours might be waiting for it — could you arrange a return? If you've already returned it, ask Ana to mark it returned."
  - Lender-side: "Sam's loan of your drill is 2 days past due. We've sent Sam a reminder. [Mark as returned] [Message Sam]"
- **Timeline entries mirror sends**: "Reminder sent · 2 days ago", "Reminder failed (email bounced) · retry scheduled", "Marked returned by Ana · 1 Jan". Failed sends must be visible to admin (heuristic #9) and should state the next step.
- **Idempotency/de-duplication**: never send the same reminder twice. Record each send in the activity table and check it before sending. This is an engineering inference supporting UX.
- Let users see (and ideally opt out of non-essential) notifications in account settings. Transactional reminders can stay on by default.

### Gaps
- No peer-reviewed or industry study on optimal reminder frequency/notification fatigue for P2P lending was retrieved. The cadence above is a reasoned inference. Brooklyn PL's specific results and message variants were not retrieved (403).
