# Job Emails Manager

**An AI assistant that triages recruiter emails in Gmail, drafts the replies, and negotiates your rate — with you in control of anything that matters.**

Recruiters send the same low-value work all day: read the job, judge fit, reply, deflect "let's hop on a call," attach a resume, fill skill matrices, haggle over rate — often for the *same role* sent by several competing vendors. This automates the repetitive parts and surfaces a clean, priority-ranked view of what's worth your attention.

It runs entirely inside your own Google account as a Google Apps Script, checking Gmail about once a minute. Non-recruiter email is never touched.

---

## What it does

- **Reads & classifies** every new recruiter email with Claude.
- **Auto-replies** to low-risk messages (ask for details + attach resume, "email not call," polite declines).
- **Negotiates rate** within a band you set — and gets the recruiter to name their number first.
- **Handles hourly *and* annual** pay: contract rates and FTE base salaries, with separate bands.
- **Fills skill matrices** from your resume and a self-growing answer library.
- **Spots duplicate opportunities** — the same end-client role from competing vendors — and keeps them all warm.
- **Schedules interviews** only inside your real availability, checking your calendar first.
- **Ranks your pipeline** by rate, closeness-to-close, and fit, in a Google Sheet.

### You always decide the things that can't be undone
Two actions are **never** automated — they wait for your one-word approval in the pipeline sheet:
1. **Accepting a final rate.**
2. **Letting a vendor submit you to the client** (the safeguard against being double-submitted and blacklisted).

And the whole system ships in **dry-run mode** — it drafts everything and sends nothing until you trust it.

---

## How it works

```mermaid
flowchart LR
    A[New Gmail email] --> B{Recruiter?}
    B -- no --> Z[Leave it alone]
    B -- yes --> C[Claude extracts the details]
    C --> D[Group with duplicate opportunities]
    D --> E[Rules decide the action]
    E --> F[Draft the reply + attach resume]
    F --> G{What kind of action?}
    G -- low risk --> H[Auto-send]
    G -- sensitive --> I[Hold for your review]
    G -- rate / submission --> J[Wait for your approval]
    H & I & J --> K[Update the pipeline sheet]
```

**The golden rule: _AI advises, rules decide._** Claude only ever reads and extracts information. A separate, deterministic rules engine makes every send / hold / negotiate / approve decision — so the AI is never the only thing standing between you and an irreversible action.

---

## Architecture at a glance

| Piece | Job |
|-------|-----|
| **Ingest** | Find unread recruiter mail; label what's processed. |
| **Classifier** | Claude → structured data (type, rate, employment, fingerprint). |
| **Clusterer** | Detect the same role across competing vendors. |
| **Negotiator** | Counter within your band; ask them to disclose first. |
| **Rules Engine** | The single decision-maker: send · counter · hold · gate. |
| **Reply Builder** | Compose the email + attach resume/ID. |
| **Scheduler** | Validate interview times against your calendar. |
| **Pipeline** | Priority-ranked view of every opportunity. |
| **Learner** | Grow the answer library from replies you approve. |

Everything is plain JavaScript with no build step. The same files run unchanged in Apps Script and under Jest (**150+ tests**), because each component takes its dependencies by injection.

---

## Tech

Google Apps Script (Gmail, Sheets, Drive, Calendar) · Claude API · Jest · clasp.

Your data stays in your Google account. The only external call is to the Claude API for reading and drafting.

---

## Setup

See the implementation plan in [`docs/superpowers/plans`](docs/superpowers/plans) for the full build, and the deploy steps: push with `clasp`, add your Claude API key as a Script Property, fill in your config, then run `setup()` and let it draft in dry-run mode until you trust it.

> Configure everything — criteria, rate bands, interview windows — in one editable block at the top of `src/Config.js`.
