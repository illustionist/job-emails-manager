# Job Emails Manager — Design Spec

**Date:** 2026-06-21
**Owner:** Christian Ceballos (isc.christianceballos@gmail.com)
**Status:** Draft — awaiting review

---

## 1. Problem

Recruiters send job descriptions and follow-ups to Christian's Gmail all day. Each
email demands the same low-value work: read it, judge fit, write a reply, deflect the
"let's hop on a call" requests, attach his resume, fill in skill matrices by hand, and
occasionally negotiate rate/salary. This consumes a large share of his daily time. He
wants the repetitive email handling automated while keeping full control over anything
that touches money, identity, or commitments — and he wants to see, at a glance, which
active opportunities matter most.

## 2. Goals

- Auto-read new recruiter/job emails in near-real-time.
- Classify each email and extract structured fields (company, role, pay, remote,
  contract vs FTE, wants-a-call, mentions-money, fit score, confidence).
- **Auto-send** low-risk, repetitive replies; **hold for review** anything sensitive.
- Attach the **resume** to appropriate replies automatically.
- Attach **ID documents** only when a recruiter explicitly requests them, and **only on a
  held draft the user approves** — never auto-sent.
- Auto-fill **inline skill matrices** from the resume and a growing **answer library**.
- **Learn** from approved answers so future matrices pre-fill themselves.
- Offer an easy **edit-before-send** path (Gmail drafts).
- Maintain a **priority-ranked pipeline view** of every active opportunity, scored by
  pay, closeness-to-close, and fit, including RTR status and interview stage.
- Leave all non-recruiter email completely untouched.

## 3. Non-Goals (out of scope for v1)

- ❌ Auto-*sending* any salary, offer, RTR-signing, or ID reply → always held, by design.
- ❌ Filling skill matrices that arrive as **links to portals/forms** (anti-bot wall) →
  detected and flagged for manual handling. Only **inline-table** matrices are auto-filled.
- ❌ Applying to jobs / form autofill → separate track (Simplify Copilot extension).
- ❌ Non-Gmail email or multiple email accounts.
- ❌ Parsing skill matrices delivered as Excel/Word attachments (deferred; current need is
  inline tables only).

## 4. Approach

**Google Apps Script** hosted inside Christian's own Google account, fired by a
time-driven trigger every ~1 minute (near-real-time for email). Chosen over a cloud
server (overkill) or no-code tools (recurring cost, less control): native Gmail access
(read/label/draft/send/attach), free hosting, runs even when his computer is off, native
Google Drive access for resume/ID files, native Google Sheets for the answer library and
pipeline, and `UrlFetchApp` to call the Claude API for the classification/drafting brain.

**Cost:** Free hosting. Requires an Anthropic API key; per-email cost is a fraction of a
cent.

## 5. Architecture & Flow

```
Apps Script · time-driven trigger every 1 min
  1. Find new mail   — Gmail query: unread in inbox, NOT labeled "AI/Processed"
  2. Recruiter/job email?  — Claude API classifies; if no → label "AI/Ignored", stop
  3. Classify TYPE + extract fields — Claude API returns JSON
  4. Build reply payload:
       • attach resume?      (per reply type / explicit request)
       • attach ID?          (only if explicitly requested → forces HOLD)
       • inline skill matrix? → fill from Answer Library + resume
  5. Decide action — deterministic rules engine (reads config):
       • SAFE type + passes rules  → compose reply → SEND → label "AI/Sent"
       • SENSITIVE / low-confidence / ID / unresolved matrix → DRAFT → label "AI/Review"
  6. Update the Pipeline sheet (stage, pay, fit, priority score, next action)
  7. Log the action to the Log sheet
Learning pass (same trigger or separate):
  • Scan AI/Review threads where the user has SENT a reply → harvest approved
    skill-matrix answers into the Answer Library.
```

Every processed message is labeled so it is never handled twice. Non-recruiter mail is
labeled `AI/Ignored` and otherwise left alone.

## 6. Decision Logic (the "safe vs hold" brain)

Two layers — **AI advises, rules decide.** AI must never be the only thing between
Christian and an auto-sent salary number, ID document, or experience claim.

1. **Claude classifies + extracts** per email:
   `{ type, company, role, pay, remote, contract, wants_call, mentions_salary,
   requests_id, has_inline_matrix, fit_score (0–100), confidence (0–100) }`.
2. **Deterministic rules engine** (plain code, reads config) makes the send/hold call.

### Reply categories & default actions
| Type | Default action | Notes |
|------|----------------|-------|
| `email-not-call` | Auto-send | "Not available by phone for a while, responsive over email." |
| `ask-for-details` | Auto-send (+ resume) | Thanks + asks for missing basics (JD, pay, remote, contract). |
| `polite-decline` | Auto-send | Courteous pass on clear non-fits (location/stack/below floor). |
| `interview-scheduling` | Auto-send *only* within preferred windows | Else → review. |
| `skill-matrix` | **Hold** by default; auto-send *only* if every skill is covered by the approved Answer Library at high confidence | Never fabricates proficiency. |
| `id-request` | **Hold always** | ID pre-attached to draft; user confirms recipient. |
| `salary-negotiation` | **Hold** | Claude drafts a counter from target numbers; never auto-sent. |
| `offer` | **Hold** | Always review. |
| `rtr-request` | **Hold** | Right-To-Represent signing always reviewed. |
| `other / unclear` | **Hold** | Default-safe. |

**Auto-send requires ALL:** type is in the auto-send set above · `confidence ≥ threshold`
· `mentions_salary == false` · `requests_id == false` · (if scheduling) times ∈ preferred
windows · (if matrix) fully Answer-Library-covered.

## 7. Attachments

- **Resume:** stored in a designated Google Drive folder; attached automatically to
  `ask-for-details` replies and whenever the recruiter asks for it.
- **ID documents:** stored in a separate Drive folder; attached **only** when
  `requests_id == true`, and **only to a held draft** in `AI/Review`. Never auto-sent.

## 8. Skill-Matrix Auto-Fill

- Triggered when `has_inline_matrix == true`.
- Claude extracts the matrix rows (skill + requested columns, e.g. years / proficiency).
- Fill order per skill: **(1) Answer Library** (approved phrasing/values) → **(2) resume-
  derived** evidence → **(3) unresolved** → flagged in the draft for the user to complete.
- The completed matrix is composed as an inline table in the reply.
- Auto-send only if every row was resolved from the Answer Library at high confidence;
  otherwise the reply is held for review.

## 9. Answer Library (learning)

- A Google Sheet tab: `skill | value(s) | proficiency | preferred_phrasing | source |
  last_updated`.
- **Read** during matrix fill (case-insensitive / fuzzy match on skill name).
- **Write-back:** the learning pass scans `AI/Review` threads where the user has sent a
  reply, extracts the final matrix answers via Claude, and upserts them into the library.
  Approved answers thus pre-fill future matrices — the system grows more autonomous over
  time.

## 10. Review & Edit Mechanism

Held replies are real Gmail drafts under the `AI/Review` label — reviewed, edited, and
sent from Gmail on phone or desktop. No separate app. Salary negotiation, ID requests, and
unresolved matrices all flow through here. Sending an edited draft is also the signal the
learning pass uses to capture approved answers.

## 11. Pipeline View (priority-ranked)

A Google Sheet tab, one row per active opportunity (email thread):
`company | role | recruiter | pay | contract | stage | rtr_status | fit_score |
last_activity | priority_score | next_action`.

- **Stage** is derived from the email-type progression: `new → details → screening →
  interview → offer → closed`.
- **rtr_status** tracks whether a Right-To-Represent has been confirmed.
- **priority_score** = weighted function of normalized pay, closeness-to-close (later
  stage = higher), and fit score. Sheet is sorted descending so the highest-value,
  nearest-to-close opportunities sit on top.
- **next_action** summarizes what's pending (e.g. "awaiting your approval on salary
  counter", "interview to schedule").

## 12. Configuration (editable block at top of script)

- Name + short bio line (drafting context).
- Criteria: salary floor, target titles/stack, remote-only?, contract vs FTE, locations.
- Preferred interview windows (e.g. "weekdays 1–4pm CT").
- Phone-boundary wording.
- Drive folder IDs for resume and ID documents.
- `confidenceThreshold`.
- `priorityWeights` (pay / closeness / fit).
- `dryRun` master switch — drafts everything, sends nothing (trust-building period).

## 13. Gmail Labels

- `AI/Processed` — parent marker; prevents double-handling.
- `AI/Sent` — an auto-reply was sent.
- `AI/Review` — a draft is waiting for Christian.
- `AI/Ignored` — non-recruiter; untouched.

## 14. Error Handling

- Claude API failure on a message → leave unlabeled (retry next run); after N retries →
  `AI/Review` + logged, so nothing is silently dropped.
- Malformed/invalid JSON from Claude → treat as low-confidence → hold for review.
- Missing resume/ID file in Drive → hold the reply + log a clear error.
- Quota/rate limits → catch, log, resume next trigger.
- All actions logged to the Log sheet for an audit trail.

## 15. Data Stores (one Google Sheet, multiple tabs)

- `Log` — one row per action (date, company, role, recruiter, type, fit, action, pay).
- `AnswerLibrary` — the learning store (Section 9).
- `Pipeline` — the priority-ranked opportunity view (Section 11).

## 16. Components (isolation boundaries)

- **Ingest** — Gmail query + labeling; finds unprocessed recruiter mail.
- **Classifier** — Claude call returning the structured JSON (Section 6).
- **MatrixFiller** — fills inline matrices from AnswerLibrary + resume.
- **ReplyBuilder** — composes reply text + attachments.
- **RulesEngine** — deterministic send/hold decision.
- **Mailer** — sends or drafts via GmailApp.
- **PipelineUpdater** — upserts the Pipeline tab + priority score.
- **Learner** — harvests approved answers into AnswerLibrary.
- **Config** — single editable settings block.

Each is a separate function/file with a clear input/output so it can be tested in
isolation (e.g. RulesEngine is pure: JSON + config in → decision out).

## 17. Open Questions for Implementation

- Exact wording/tone for each auto-send template (capture Christian's voice at setup).
- Specific criteria values (salary floor, stack, locations, interview windows).
- Confidence threshold + priority weights starting values (start in `dryRun`, then tune).
- Format of resume data the MatrixFiller reads (structured profile vs parsed PDF).
