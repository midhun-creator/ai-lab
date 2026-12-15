# Course quizzes (built 14 Dec 2026)

Graded, untimed quizzes in a course. Not proctored: timed, watched exams are [exam mode](data-model.md#exams-exam-mode-built-12-dec-2026).

## Who does what

| Action | Who | Check |
|---|---|---|
| Create, edit, publish, unpublish, delete a draft, release results | The course **teacher** | `assertCourseTeacher` |
| See quizzes, submissions, answers; mark short answers | Course **staff** (teacher or assistant) | `staffRole` |
| See published quizzes, answer, see own result after release | **Student** with an ACTIVE enrolment in a PUBLISHED course | query scope |

Anything outside the caller's scope is **404**, the same as a missing quiz. A draft is a 404 to students.

## Rules

- Question types: **multiple choice** (one right option, 2–8 options) and **short answer**. Marks per question: 0.5–100, in halves.
- Questions are editable until a student starts (first save). After that only the title, instructions and closing time change, and the quiz can't be unpublished.
- Only a draft nobody has answered can be deleted.
- One attempt per student (`unique(quiz, student)`). Answers save as the student types (`PUT /student/quizzes/:id/answers`), so a refresh or closed tab loses nothing.
- Submit sends the final answers and moves the attempt `IN_PROGRESS → SUBMITTED` in one conditional update. A double click, a retry or a second tab gets **409**; only one attempt is ever recorded.
- On submit the server marks choice answers. The attempt is **graded** when every answered short answer has teacher marks (unanswered questions score 0).
- A teacher's marks override the automatic mark. Marks can't exceed the question's marks (422).
- Release is refused while any submission waits for marks (409). After release, students see score, the right options and feedback. A submission made after release shows once it is marked.
- The answer key (`correct_option`) and other students' answers never reach a student.
- A closing time is optional. Saves and submits after it (plus 10 s grace) get 409.
- Students are notified on publish and on release. Create, update, publish, unpublish, delete, grading, release and submit are audited.

## Tables

`quizzes`, `quiz_questions`, `quiz_attempts`, `quiz_answers` (migration `20261214144558_quizzes`). See [data-model.md](data-model.md#quizzes-built-14-dec-2026).

## Endpoints

Teacher: `GET|POST /teacher/courses/:id/quizzes`, `GET|PUT|DELETE /teacher/quizzes/:id`, `POST /teacher/quizzes/:id/{publish,unpublish,release}`, `GET /teacher/quizzes/:id/attempts`, `GET /teacher/quiz-attempts/:id`, `PUT /teacher/quiz-attempts/:id/grades`.

Student: `GET /student/quizzes`, `GET /student/courses/:id/quizzes`, `GET /student/quizzes/:id`, `PUT /student/quizzes/:id/answers`, `POST /student/quizzes/:id/submit`.

## Screens

- Teacher: class tab **Quizzes** (`/classes/:courseId/quizzes`), new, edit, quiz page (questions, submissions table, publish/unpublish/release/delete) and one attempt's marking page.
- Student: **Quizzes** in the sidebar (`/quizzes`), a **Quizzes** tab in each course, and the answering/result page `/quizzes/:id`.

## Why a separate model, not exam mode

Exam mode is built around proctoring: a required duration, one live tab (session key), violation counting and a sweep that closes expired attempts. A quiz has none of that. Quizzes reuse the course access checks, audit, notifications and the exam helpers (`courseRef`, `num`), but keep their own small tables. This settles the "Quizzes vs exams" decision in [roadmap.md](roadmap.md) as two features.

## Not built

Question bank and random questions, more than one attempt, time limits, multiple-answer/numeric questions, feeding quiz scores into the internal-marks scheme.
