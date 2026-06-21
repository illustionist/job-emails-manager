# Job Emails Manager — Design Spec

**Date:** 2026-06-21
**Owner:** Christian Ceballos (isc.christianceballos@gmail.com)
**Status:** Draft — awaiting review

---

## 1. Problem

Recruiters and staffing vendors send job descriptions and follow-ups to Christian's Gmail
all day. Each email demands the same low-value work: read it, judge fit, write a reply,
deflect "let's hop on a call" requests, attach his resume, fill skill matrices by hand,
and negotiate rate — often for the **same end-client role sourced by multiple competing
vendors**, where mishandling can get him double-submitted and blacklisted. He wants the
repetitive handling automated with strong guardrails, and a prioritized view of what
matters most.

## 2. Goals

- Auto-read new recruiter/job emails in near-real-time.
- Classify each email; extract structured fields and an opportunity fingerprint.
- **Auto-send** low-risk replies; **hold for review** sensitive ones; **auto-negotiate
  rate within a configured band**.
- Attach the **resume** automatically; attach **ID** only on a held draft (never auto-sent).
- Auto-fill **inline skill matrices** from the resume and a learning **answer library**.
- **Cluster duplicate opportunities** and run **vendor competition** automatically, with
  two human gates: **final rate acceptance** and **client submission**.
- Consolidate **same-org duplicate recruiters** (flag for the user to pick a contact;
  auto-track handoff/escalation signals).
- Maintain a **priority-ranked pipeline** grouped by opportunity cluster.
- Leave all non-recruiter email untouched.

## 3. Non-Goals (out of scope for v1)

- ❌ Auto-*accepting* a final rate or auto-*authorizing* client submission → both are
  human gates, always.
- ❌ Auto-sending ID documents → pre-attached to a held draft only.
- ❌ Filling skill matrices delivered as portal/form links or Excel/Word attachments →
  inline-table matrices only; others flagged for manual handling.
- ❌ Applying to jobs / form autofill → separate track (Simplify Copilot extension).
- ❌ Non-Gmail email or multiple email accounts.

## 4. Approach

**Google Apps Script** inside Christian's Google account, fired by a time-driven trigger
every ~1 minute (near-real-time). Native Gmail (read/label/draft/send/attach), Drive
(resume/ID), Sheets (data stores), and `UrlFetchApp` → Claude API for classification,
drafting, matrix-filling, and duplicate judgment. Free hosting; per-email Claude cost is a
fraction of a cent. Requires an Anthropic API key.

## 5. Architecture & Flow

```
Apps Script · time-driven trigger every 1 min
  1. Ingest      — Gmail query: unread in inbox, NOT labeled "AI/Processed"
  2. Recruiter?  — Claude classifies; if no → label "AI/Ignored", stop
  3. Extract     — Claude returns JSON: type, fields, fingerprint, signals
  4. Cluster     — match to an existing opportunity cluster or create one
                   (vendor-competition vs same-org duplicate vs new)
  5. Build reply — resume? ID(→hold)? inline matrix→fill? negotiation→counter?
  6. Decide      — deterministic RulesEngine (reads config + cluster state):
                   • auto-send | auto-counter(in band) | HOLD(review) | GATE(user)
  7. Act         — send / draft / stall-trailing-vendors / request user gate
  8. Update      — Pipeline + Opportunities + Vendors sheets
  9. Log         — append to Log sheet
Learning pass: harvest approved skill-matrix answers from sent AI/Review threads.
```

Every processed message is labeled so it is never handled twice. Non-recruiter mail is
left alone.

## 6. Decision Logic ("AI advises, rules decide")

Claude extracts; a deterministic RulesEngine decides. AI is never the only thing between
Christian and an irreversible or sensitive action.

**Claude extraction per email:**
`{ type, company, end_client, role, location, pay/rate, contract, wants_call,
mentions_salary, requests_id, has_inline_matrix, handoff_signal, fingerprint,
fit_score, confidence }`.

### Reply categories & default actions
| Type | Default action |
|------|----------------|
| `email-not-call` | Auto-send |
| `ask-for-details` | Auto-send (+ resume) |
| `polite-decline` | Auto-send |
| `interview-scheduling` | Auto-send only within preferred windows; else hold |
| `skill-matrix` | Hold; auto-send only if fully Answer-Library-covered |
| `salary-negotiation` | **Auto-counter within rate band**; outside band/below floor/over max rounds → hold |
| `final-rate-acceptance` | **GATE** — human confirmation required |
| `client-submission` | **GATE** — human confirmation required |
| `id-request` | Hold (ID pre-attached to draft) |
| `offer` | Hold |
| `rtr-request` | Hold |
| `other / unclear` | Hold |

**Auto-send requires ALL:** type in the auto-send set · `confidence ≥ threshold` ·
`requests_id == false` · (scheduling) times ∈ preferred windows · (matrix) fully covered ·
(negotiation) counter within band and rounds < `maxAutoRounds`.

## 7. Attachments

- **Resume:** Drive folder; auto-attached to `ask-for-details` and explicit requests.
- **ID:** separate Drive folder; attached only when `requests_id == true`, only to a held
  draft in `AI/Review`. Never auto-sent.

## 8. Skill-Matrix Auto-Fill

Inline-table matrices only. Claude extracts rows; fill order: **Answer Library → resume →
unresolved (flagged)**. Completed matrix composed as an inline reply table. Auto-send only
if every row resolved from the Answer Library at high confidence; else hold.

## 9. Answer Library (learning)

Sheet tab `skill | value(s) | proficiency | preferred_phrasing | source | last_updated`.
Read during matrix fill (fuzzy skill match). Write-back: the learning pass scans
`AI/Review` threads where the user sent a reply, extracts the final answers via Claude, and
upserts them. The system grows more autonomous as the library fills.

## 10. Opportunity Clustering & Vendor Competition

**Fingerprint.** Each email yields a fingerprint from `end_client` (if disclosed) + `role`
title + `location` + JD-content similarity + req ID (if present). Claude judges fuzzy
"same req?" cases. Threads are grouped into an **opportunity cluster**.

**Cluster types & behavior:**
- **Vendor competition** (same req, *different* organizations):
  - Auto-open rate negotiation with each vendor ("not available by phone now, let's
    negotiate by email — what's your max rate?").
  - Auto-counter each within the configured rate band; track each vendor's current rate.
  - Designate the **leader** = highest current net rate. Auto-**stall** (keep warm, never
    hard-decline) trailing vendors with a holding reply.
  - **GATE — final rate acceptance:** accepting any agreed final rate requires user OK.
  - **GATE — client submission:** authorizing *any* vendor to submit Christian to the end
    client requires user OK. This is the blacklist-prevention gate. Only after the user
    greenlights one vendor are the others auto-declined.
- **Same-org duplicate** (same organization, multiple recruiters):
  - **Flag for the user to pick** the contact; do not auto-engage multiple.
  - Track `handoff_signal` ("passing you to my manager", "taking over from my colleague");
    surface escalations so the user can switch the primary contact.
- **New opportunity:** create a cluster, proceed normally.

**Guardrails:** `rateFloor` is never crossed. Two human gates (rate acceptance,
submission) are structural. Trailing vendors are stalled, never declined, until a winner
is gated-in — so a leader falling through doesn't burn the alternatives.

## 11. Pipeline View (priority-ranked, cluster-grouped)

Sheet tab, grouped by opportunity cluster, one sub-row per vendor/thread:
`cluster | end_client | role | vendor | recruiter | current_rate | contract | stage |
rtr_status | fit_score | leader? | last_activity | priority_score | pending_gate |
next_action`.

- **Stage:** `new → details → screening → negotiation → interview → gate-pending → submitted → closed`.
- **priority_score:** weighted normalized rate + closeness-to-close + fit (`priorityWeights`
  configurable). Sorted descending.
- **pending_gate:** flags clusters awaiting a user decision (rate acceptance / submission /
  same-org contact choice).

## 12. Configuration (editable block at top of script)

- Name + short bio line.
- Criteria: target titles/stack, remote-only?, contract vs FTE, locations.
- **Rate band:** `rateFloor` (hard minimum), `rateTarget`, `rateCeiling`, `maxAutoRounds`.
- Preferred interview windows.
- Phone-boundary wording.
- Drive folder IDs (resume, ID).
- `confidenceThreshold`, `priorityWeights`.
- `dryRun` master switch (drafts everything, sends nothing — trust-building).

## 13. Gmail Labels

`AI/Processed` (marker), `AI/Sent`, `AI/Review`, `AI/Gate` (awaiting a human gate),
`AI/Ignored`.

## 14. Error Handling

- Claude failure → retry next run; after N retries → `AI/Review` + logged.
- Invalid JSON / low confidence → hold for review.
- Missing resume/ID file → hold + clear error.
- Uncertain duplicate match → treat conservatively (do NOT auto-decline; surface to user).
- Quota/rate limits → catch, log, resume next trigger.
- All actions logged for audit.

## 15. Data Stores (one Google Sheet, multiple tabs)

- `Log` — one row per action.
- `AnswerLibrary` — learning store (§9).
- `Opportunities` — clusters: fingerprint, type, leader, gate status.
- `Vendors` — per vendor/thread: org, recruiter, current rate, stall state.
- `Pipeline` — priority-ranked, cluster-grouped view (§11).

## 16. Components (isolation boundaries)

- **Ingest** — Gmail query + labeling.
- **Classifier** — Claude → structured JSON + fingerprint + signals.
- **Clusterer/Deduper** — match/create clusters; vendor-competition vs same-org logic.
- **MatrixFiller** — fill inline matrices from AnswerLibrary + resume.
- **Negotiator** — produce a counter; enforce band/floor/rounds.
- **ReplyBuilder** — compose text + attachments.
- **RulesEngine** — pure: (extraction + cluster state + config) → decision
  (send | counter | hold | gate).
- **Mailer** — send / draft / stall via GmailApp.
- **PipelineUpdater** — upsert Opportunities/Vendors/Pipeline + priority score.
- **GateManager** — surface rate-acceptance and submission gates to the user.
- **Learner** — harvest approved answers into AnswerLibrary.
- **Config** — single editable settings block.

RulesEngine and Negotiator are pure functions (inputs in → decision out) for isolated
testing.

## 17. Open Questions for Implementation

- Auto-send template wording/tone per category (capture Christian's voice at setup).
- Concrete config values: rate floor/target/ceiling, criteria, interview windows, weights.
- How the user signals a gate decision (reply keyword? a cell in the Pipeline sheet? a
  dedicated `AI/Gate` action?) — pick at planning time.
- Resume data format the MatrixFiller reads (structured profile vs parsed PDF).
- Starting confidence threshold (begin in `dryRun`, then tune).
