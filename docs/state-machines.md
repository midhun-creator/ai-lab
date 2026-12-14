# Workflow state machines

Every workflow has an explicit state type. Transitions happen **only** through the named domain operations listed here. Each operation checks the current state, the actor's permission and any time rules **on the server**, inside a transaction, and writes an audit event and an outbox event when shown.

Implementation: each machine is a pure function `transition(state, command, context) → newState | DomainError` in `apps/api/src/<module>/domain/*.machine.ts`. It is unit tested with tables of valid and invalid transitions. Illegal transitions return `409 INVALID_STATE_TRANSITION`.

---

## 1. User account

```
INVITED ──activate──▶ ACTIVE ──suspend──▶ SUSPENDED
   │                    ▲                    │
   └──────revoke──▶ (deleted invite)         └──reinstate──▶ ACTIVE
ACTIVE/SUSPENDED ──archive──▶ ARCHIVED   (graduated/left; records kept, login blocked)
```

- `INVITED`: created or imported; the user sets a password via a one-time token (valid 7 days).
- Suspension revokes all sessions. Accounts are never hard-deleted while academic records reference them.

## 2. Academic period (academic year / semester)

```
PLANNED ──activate──▶ ACTIVE ──close──▶ CLOSED ──archive──▶ ARCHIVED
```

- Closing a semester prevents new submissions in its courses. Grades can still be changed by override, with a reason.
- Only one semester per batch can be `ACTIVE`.

## 3. Course

```
DRAFT ──publish──▶ PUBLISHED ──unpublish──▶ DRAFT
PUBLISHED ──archive──▶ ARCHIVED      DRAFT ──archive──▶ ARCHIVED
```

- Students see only `PUBLISHED` courses. `ARCHIVED` courses are read-only for everyone, and enrolled students keep access to their own records.

## 4. Enrolment

```
ACTIVE ⇄ SUSPENDED      ACTIVE ──complete──▶ COMPLETED      ACTIVE ──withdraw──▶ WITHDRAWN
```

## 5. Publishable content (section, resource, assignment, experiment, quiz)

```
DRAFT ──publish──▶ PUBLISHED ──hide──▶ HIDDEN ──publish──▶ PUBLISHED
```

- Visibility to a student = `PUBLISHED` ∧ the parent section is `PUBLISHED` ∧ `availableFrom ≤ now` (server time) ∧ access restrictions are met.
- Publishing emits an `activity.published` event, which notifies enrolled students.
- Destructive edits after publication (e.g. changing max marks once there are submissions) are blocked or require explicit confirmation plus an audit reason.

## 6. Assignment submission

One `submission` per (assignment, student). Each submit creates an immutable `submission_version`.

```
           saveDraft                submit (window open)
  NEW ─────────────▶ DRAFT ─────────────────────────────▶ SUBMITTED
                       ▲                                      │
                       │ (student edits draft of next version)│ startGrading (optional)
                       │                                      ▼
        RETURNED ◀──return(reason)── GRADING ◀────────────────┘
          │                             │
          └──submit (resubmission       └──grade──▶ GRADED ──release──▶ RELEASED
             allowed, attempts left)                  │                    │
             ─────▶ SUBMITTED                         └──return──▶ RETURNED ◀──(regrade: back to GRADED)
```

Rules enforced on `submit`:

- The student has an `ACTIVE` enrolment, the assignment is visible, and the policy allows it.
- `now ≤ cutoffAt` (or a per-student extension). After `dueAt` the version is flagged `late = true` and the late policy is applied.
- Required files and text are present, and the file types and sizes are valid.
- Attempt limit: the count of versions is below `maxAttempts`.
- **Idempotency:** a request with the same `Idempotency-Key` returns the original result.

Grade visibility: the student sees the score and feedback **only in `RELEASED`**. `GRADED` is visible only to staff.

## 7. Lab code review

Three steps: **Code → Code review → Verified**. There is no written record: the student's code is what gets reviewed. One `lab_submission` per (experiment, student). Each submission of code is an immutable `lab_submission_version`.

```
NOT_STARTED ──submit──▶ SUBMITTED ──startReview──▶ IN_REVIEW ──verify──▶ VERIFIED
                             ▲                          │
                             │      requestCorrection(comment)
                             │                          ▼
                             └────────submit──── CORRECTION_REQUESTED
```

- `submit` needs the code's last run to have passed the visible tests. Changing the code resets that, so code edited after a correction must pass again before it is resubmitted. Each `submit` creates version n+1.
- The code is read-only while `SUBMITTED` or `IN_REVIEW`, and after `VERIFIED`.
- `requestCorrection` stores the comment against the **specific version** reviewed.
- `verify` (course teacher only) awards marks and is terminal. Undoing it requires `unverify` with a mandatory reason; the original review row is kept.

## 8. Quiz attempt

```
(eligible) ──start──▶ IN_PROGRESS ──submit──▶ SUBMITTED ──autoGrade──▶ GRADED ──release──▶ RELEASED
                           │                        │
                           └──deadline passes──▶ (auto-submitted by server)    └──needs manual──▶ NEEDS_GRADING ──grade──▶ GRADED
```

- `start` checks the open window, the attempt limit and that no attempt is already `IN_PROGRESS`. It sets `startedAt = now` and `deadlineAt = min(startedAt + timeLimit, quiz.closesAt)`. Both are **server time**.
- `saveAnswer` is accepted only while `now ≤ deadlineAt + 5s grace` (network grace). The client timer only displays `deadlineAt`.
- A BullMQ delayed job (plus a sweeper every minute) auto-submits expired attempts. Reading an expired attempt also closes it lazily.
- `regrade` (answer key corrected) recalculates and writes `grading_results` history; the attempt stays `GRADED`/`RELEASED`.

## 9. Grade (gradebook entry)

```
(none) ──record──▶ DRAFT ──release──▶ RELEASED
RELEASED ──override(reason)──▶ RELEASED   (new grade_history row)
```

- A missing grade (`null`, no row) ≠ zero. An `EXCUSED` flag excludes the item from aggregation.
- Students read only `RELEASED` grades. The course total is calculated only from released items, unless the teacher is viewing.

## 10. Background job / execution job / AI request

```
QUEUED ──▶ RUNNING ──▶ COMPLETED
                  └──▶ FAILED (retryable → QUEUED, up to N attempts)
QUEUED/RUNNING ──cancel──▶ CANCELLED
```

Execution results add an outcome: `ACCEPTED | WRONG_ANSWER | COMPILE_ERROR | RUNTIME_ERROR | TIME_LIMIT | MEMORY_LIMIT | OUTPUT_LIMIT | SERVICE_UNAVAILABLE`.

## 11. Notification

```
CREATED ──deliver(in-app)──▶ UNREAD ──markRead──▶ READ
```

Email delivery (later) is a separate per-channel record with `PENDING → SENT | FAILED (retry)`.
