# My submissions (built 14 Dec 2026)

`/submissions` (sidebar: **Submissions**, students only) lists the student's assignments and lab code across their courses, each linking to its own assignment page or experiment page.

## What is listed

- An assignment with a saved draft or at least one submitted version.
- An experiment whose code was sent to the teacher (a lab submission), or code written in the lab and not sent yet (a draft).

It is built from the same per-student context as the assignment and lab pages (`StudentContextLoader`): only the student's own rows, in courses with an ACTIVE enrolment, on published, visible activities. Withdrawn courses and other students' work never appear.

## Stages

One stage for both kinds, so they filter together. The badge keeps each page's own word.

| Stage | Assignment | Lab |
|---|---|---|
| Draft | draft saved, not submitted | code written, not sent |
| Submitted | SUBMITTED | SUBMITTED |
| Under review | GRADING, or GRADED but not released | IN_REVIEW |
| Returned | RETURNED | CORRECTION_REQUESTED |
| Completed | RELEASED (Graded) | VERIFIED |

Marks and feedback show only where the student can already see them: released assignment reviews; lab marks and review comments.

## Page

Status chips with counts, search (title or course), course filter, type (All / Assignments / Lab) and sort (recently updated, oldest, title, course). Filters live in the URL. Endpoint: `GET /student/submissions`.
