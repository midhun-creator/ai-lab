# Student Section: recommendations before we finalise it

**Date:** 10 December 2026
**Type:** research and planning only. Nothing in this report has been built, installed or changed.
**Scope:** the student side of AI LAB. Teacher and admin work is mentioned only where a student feature needs it.

---

## 1. Summary

The Student Section already covers the core of a modern LMS well: a Today dashboard, courses with modules and sections, resources, assignments with drafts and versions, a full lab flow (code → code review → verified), attendance with a threshold, a calendar, notifications, performance reports, a ⌘K search and an AI tutor with viva practice. The design and motion are already ahead of Moodle, Canvas and Google Classroom.

The gaps are mostly in five places:

1. **Getting work in and feedback out.** Assignments accept typed text only (no files or photos of handwritten work), and feedback has no single place to land.
2. **Reaching students outside the app.** There are no email digests, notification preferences, calendar subscriptions or phone install, even though the email system (Mailpit in development) is already in place.
3. **Lab-specific depth.** Line-by-line review comments, version diffs, hints on failing tests and a printable lab record would make AI LAB clearly better than a general LMS for programming labs.
4. **Study tools.** Question papers and viva questions are already in the system but are not yet used for revision (practice, spaced review, topic trends).
5. **Accessibility.** Dark mode is marked "soon". Read-aloud, text size and a dyslexia-friendly font are standard in Canvas and missing here.

**Recommended before finalising the Student Section (Tier 1):** file submissions, a recent-feedback panel, submission receipts, notification preferences with email, the attendance "what it takes" projection, a calendar feed, line-anchored lab review comments with version diff, and the accessibility basics.

Everything else is ranked in §4 and summarised in §5.

---

## 2. What the Student Section has today

| Area | What exists now |
| --- | --- |
| **Today** | Continue card (pick up where you left off), attendance ring, due this week, experiments verified, average mark, upcoming work |
| **Courses** | Course cards with progress; course page with Overview, Experiments, Notes and Question papers tabs; modules with activities; "Up next here" |
| **Resources** | Pages, links, video and files; mark as complete; next-activity link |
| **Assignments** | List and detail; typed answer with autosaved draft; submit and resubmit (versions); late flag; released mark and teacher feedback |
| **Lab** | Lab board with filters; experiment page (aim, theory, algorithm, viva questions); coding workspace with run, autosave and submit; review status and Verified lock |
| **Attendance** | Overall and per-course percentage with the 75% threshold warning |
| **Calendar** | Classes and due dates |
| **Notifications** | Bell with unread count, popover, full list, mark read |
| **Reports** | Assignments, labs verified, attendance, per-course marks |
| **AI tutor** | Orb + sidebar on every page; answer cards; viva practice card |
| **Account** | Settings (theme accent, tilt, reduce motion, replay intro, profile), security (sessions, change password), forgot password with emailed code |

**Already planned on the roadmap (not repeated as new ideas below):** quizzes and proctored exams, the gradebook, at-risk flags, full global search, plagiarism check and the AI assistant in the workspace (Phases 4 and 5), and the mobile app, discussions and badges (after Release 1). Where a recommendation touches one of these, it says how the student side should look.

---

## 3. What other platforms do (research notes)

- **Canvas** now offers students a widget dashboard with all coursework from every course in one list, overall grades, and a **Recent Grades & Feedback** widget so students read comments without opening each course; it also has an updated To-Do list ([Rutgers](https://canvas.rutgers.edu/2026/05/25/canvas-student-dashboard-changes/), [Instructure changelog](https://community.instructure.com/en/discussion/comment/1256853)). Students can **subscribe to their calendar in Google Calendar** through an iCal feed; universities advise subscribing rather than importing, and note sync can lag up to a day ([Canvas guide](https://community.canvaslms.com/t5/Student-Guide/How-do-I-subscribe-to-the-Calendar-feed-using-Google-Calendar-as/ta-p/535), [UMN](https://it.umn.edu/services-technologies/how-tos/canvas-view-calendar-ical-feed-subscribe)). **Immersive Reader** reads text aloud with highlighting and line focus, and a **dyslexia-friendly font** can be switched on in account settings ([CSULB](https://www.csulb.edu/academic-technology-services/canvas-at-the-beach/canvas-immersive-reader), [IIT](https://www.iit.edu/cli/digital-accessibility/a11y-canvas-features-students)). The **Scheduler** lets students book office-hour slots ([UW–Madison](https://kb.wisc.edu/101518)).
- **Moodle 5.x** added an AI **"Explain"** action for learners, an **Activities overview** with dates and completion in one list, completion and dates shown at the top of each activity, dark mode (5.3) and SMS as a notification channel ([Moodle docs](https://docs.moodle.org/500/en/New_for_students), [Catalyst](https://www.catalyst-ca.net/blog/introducing-moodle-lms-5-0), [Open LMS](https://support.openlms.net/hc/en-us/articles/25767173553180-Moodle-5-0-And-5-1-Essential-Release-Highlights), [Activities overview](https://docs.moodle.org/500/en/Activities_overview)).
- **Google Classroom with Gemini** lets students turn their class materials into **practice quizzes, flashcards and study guides**, with starter prompts that pick up the class and assignment, and "Learn with Gemini" on items in Due Soon ([Google](https://blog.google/products-and-platforms/products/education/iste-students-2026), [Workspace Updates](https://workspaceupdates.googleblog.com/2026/08/gemini-in-google-classroom-is-expanding-to-users-of-all-ages-with-contextualized-Gemini-starter-prompts-for-students.html)).
- **D2L Brightspace** has the Lumi tutor inside course content and insights for teachers on how learners use quizzes ([D2L](https://www.d2l.com/newsroom/new-d2l-lumi-features-enhance-personalized-learning-and-language-capabilities/)).
- **Programming platforms.** GitHub Classroom runs tests on every push and can open a **feedback pull request** where teachers comment line by line on the diff ([GitHub docs](https://docs.github.com/en/education/manage-coursework-with-github-classroom/teach-with-github-classroom/leave-feedback-with-pull-requests), [autograding](https://docs.github.com/en/education/manage-coursework-with-github-classroom/teach-with-github-classroom/use-autograding)). zyLabs gives **AI hints on failing tests** (sending only the code and assignment context, no personal data) and **code playback** of how a student wrote their program; Codio offers Socratic hints and error explanations ([zyBooks](https://www.zybooks.com/zylabs-user-guide/), [Codio](https://codio.com/s/features)).
- **Evidence on AI help.** AI tutors that give hints instead of answers are the accepted design, but uptake can be low: a Khanmigo study found students used it little and gains were modest ([KQED MindShift](https://www.kqed.org/mindshift/66662/students-didnt-get-answers-from-khanmigo-they-didnt-want-its-questions-either), [Edutopia](https://www.edutopia.org/article/ai-tutors-work-guardrails/)). For compiler errors, a 106-student study found GPT-4 explanations beat normal messages in only 1 of 6 tasks, while expert-written messages beat both ([arXiv 2409.18661](https://export.arxiv.org/pdf/2409.18661)). **Lesson:** put AI help where the student is stuck (failing test, error), keep it hint-first, and measure use.
- **Evidence on nudges and dashboards.** A randomised trial of 556 first-years found a weekly email with a dashboard changed online behaviour but not exam scores ([Springer](https://link.springer.com/article/10.1007/s10734-020-00560-z)); reviews find nudges work mostly in the short term ([IRRODL](https://www.irrodl.org/index.php/irrodl/article/view/5407/5647)). **Lesson:** nudges should be concrete and actionable ("attend the next 3 classes"), not generic.
- **Evidence on spaced practice.** Spacing and retrieval beat re-reading for long-term memory ([CMU Eberly Center](https://www.cmu.edu/teaching/resources/instructionalstrategies/activelearningstrategies/spacedopractice/)), but flashcards used without guidance turn into "digital rereading" ([Times Higher Education](https://timeshighereducation.com/campus/flash-cards-work-only-when-we-teach-students-how-use-them)).
- **Low bandwidth.** PWAs give install, offline pages and push without an app store and suit slow connections and low-end phones ([IJRASET paper on rural India](https://www.ijraset.com/research-paper/low-internet-optimized-web-applications-for-rural-india)).

---

## 4. Recommendations

Each item gives: **what**, **why**, **how it would work in AI LAB**, **complexity** (Low = up to a day; Medium = a few days; High = a week or more, often needing teacher-side work) and **priority** (Essential, Recommended, Optional).

### A. Submitting work and getting feedback

#### A1. File and photo submissions for assignments

- **What:** let students attach files (PDF, images, documents, a zip) to an assignment, including phone photos of handwritten answers, alongside or instead of typed text.
- **Why:** assignments currently accept typed text only. Diploma and engineering coursework is often drawn, handwritten or produced in other tools (circuits, diagrams, reports). Every major LMS supports file submission.
- **How:** the data model already plans `submission_types[]` and file limits on assignments, and object storage is in the stack. Upload to storage with a size and type check, show thumbnails and a progress bar (the existing `UploadButton` motion fits), and keep each version's files with that version. On a phone, offer "Take photo".
- **Complexity:** Medium (storage, virus/type checks, teacher viewing side).
- **Priority:** **Essential.**

#### A2. Recent feedback panel

- **What:** one place, on Today and in Reports, listing newly released marks and teacher comments across all courses, including lab review comments, newest first, with "unread" dots.
- **Why:** Canvas added exactly this widget because students miss feedback buried inside each course. Feedback that isn't read can't help.
- **How:** a "Recent feedback" card on Today (up to 5 items) linking to the assignment or experiment; mark as seen when opened. The data (released marks, feedback text, lab review decisions) already exists.
- **Complexity:** Low.
- **Priority:** **Essential.**

#### A3. Submission receipts

- **What:** after every submission, a confirmation with the time, version number and a short reference code, shown on screen and sent by email.
- **Why:** proof of on-time submission matters in disputes ("I submitted before the deadline"). It also reassures students on slow connections.
- **How:** on submit, store a receipt reference (a short hash of the submission ID and time), show it in the version history and email it through the existing mail service.
- **Complexity:** Low.
- **Priority:** **Essential.**

#### A4. Clear deadline rules on every item

- **What:** show the open time, the due time, the late cut-off and the late policy ("late work loses 10%", "no submissions after Friday 5 pm") on each assignment and experiment, with a live countdown in the last 24 hours.
- **Why:** the data model plans `opens_at`, `due_at` and `cutoff_at`, but the student sees only a due chip. Confusion about cut-offs is a top student complaint in LMS forums.
- **How:** a small "Deadline" block on detail pages; the due chip changes tone as time runs out.
- **Complexity:** Low.
- **Priority:** Recommended.

#### A5. Rubric view before and after submitting

- **What:** show the marking rubric (criteria and levels) on the assignment page before submitting, and the selected levels with comments after marking.
- **Why:** students do better when they know how they will be marked; the data model already plans rubrics.
- **How:** a collapsible "How this is marked" panel; after release, highlight the level the teacher chose per criterion.
- **Complexity:** Medium (needs the teacher rubric editor).
- **Priority:** Recommended (build with the teacher grading screens).

### B. Programming lab (where AI LAB can stand out)

#### B1. Line-by-line review comments and version diff

- **What:** teacher review comments pinned to specific lines of the student's code, and a "what changed" diff between the student's submitted versions.
- **Why:** this is how GitHub Classroom feedback works, and it is far clearer than one comment box. When a correction is requested, the student sees exactly where; the teacher sees exactly what changed in the resubmission.
- **How:** store comments with a version number and line range. In the workspace, show markers in the gutter and a comment panel; add a "Compare with version N" toggle in the editor. Resolve comments when the student changes the line or replies.
- **Complexity:** Medium–High (both sides; the editor needs gutter markers).
- **Priority:** **Essential** for the lab review flow (Phase 4).

#### B2. Test results with a hint ladder

- **What:** a clear test-results panel (passed / failed, expected vs actual output, with differences highlighted), and on a failing test a step-by-step hint ladder: first a nudge, then a more specific hint, then a pointer to the line. Never the full solution.
- **Why:** zyLabs and Codio both put AI hints exactly at failing tests, where students are stuck. Research shows hint-first design is accepted but that plain AI error explanations don't reliably speed up fixes, so hints must be specific and short.
- **How:** reuse the tutor service with the experiment's aim, the failing test and the student's code only (no personal data, as zyLabs does). Count hints used and show the count to the teacher in review. Let teachers turn hints off per experiment.
- **Complexity:** Medium (depends on the execution and AI services from the hardware track).
- **Priority:** **Essential** when code execution goes live (Phase 4).

#### B3. Printable lab record

- **What:** a "Lab record" page per course that compiles every verified experiment (number, aim, algorithm, program, sample output, date verified, teacher's verification) into a clean, printable PDF.
- **Why:** Indian diploma and engineering colleges require a lab record notebook for each lab course, usually written by hand from the same content. Generating it from verified work saves students hours and makes AI LAB uniquely useful. No general LMS does this.
- **How:** a print stylesheet or server-side PDF of the experiment pages; only Verified experiments are included; a cover page with the student, course and teacher. Teachers could optionally require the printed record.
- **Complexity:** Medium.
- **Priority:** Recommended (strong differentiator; confirm with teachers that the college accepts a printed record).

#### B4. Code history and restore

- **What:** a timeline of autosaved snapshots and runs in the workspace, with "restore this version".
- **Why:** students lose working code when they break it. Code playback is also what zyLabs and Codio use for academic-integrity review.
- **How:** keep a snapshot at each run and every few minutes of typing (the workspace already autosaves); a slider in the editor to step back.
- **Complexity:** Medium.
- **Priority:** Optional (useful; also supports the plagiarism work in Phase 4).

#### B5. Viva readiness

- **What:** turn the existing viva card into a short practice routine: the student answers each viva question (typed or spoken), rates their confidence, and the tutor gives a short model answer and points to the theory section. Questions answered with low confidence come back later (see C2).
- **Why:** viva is part of every lab mark in this setting. The viva questions are already stored per experiment.
- **How:** extend the tutor's viva card; save confidence per question; show "viva ready" on the experiment page.
- **Complexity:** Low–Medium.
- **Priority:** Recommended.

### C. Study and revision tools

#### C1. Question-paper insights

- **What:** for each course, show which topics or modules came up most often in past question papers, and let students mark papers as practised.
- **Why:** students already prepare from previous papers; showing the pattern ("Linked lists appeared in 4 of the last 5 papers") is a high-value, low-noise feature no mainstream LMS offers.
- **How:** tag paper questions by module (teacher side, or AI-suggested tags that a teacher confirms), then show a small frequency chart on the Question papers tab; a "Practised" toggle per paper.
- **Complexity:** Medium (tagging is the work).
- **Priority:** Recommended.

#### C2. Spaced revision

- **What:** short daily revision sets built from viva questions, past-paper questions and teacher-written self-check questions, scheduled by spacing (questions you got wrong come back sooner).
- **Why:** spaced retrieval is one of the best-supported study methods. Google Classroom now generates practice quizzes and flashcards from class materials. Guidance matters: without it, flashcards become rereading.
- **How:** a "Revise" card on Today with 5 questions a day; a simple spacing schedule (for example 1, 3, 7, 14 days); answers are self-checked or auto-checked. It can share the question bank planned for Phase 5.
- **Complexity:** Medium–High.
- **Priority:** Optional (strong once the question bank exists).

#### C3. "Explain this" on any content

- **What:** select text in a resource, experiment or paper and choose "Explain", "Give an example" or "Quiz me on this", answered by the tutor in the sidebar.
- **Why:** Moodle 5.0 added exactly this, and it brings AI help to where the student is reading, which fixes the low-uptake problem seen with separate tutor pages.
- **How:** a small selection menu that sends the selected text and the page context to the existing tutor sidebar.
- **Complexity:** Low–Medium (the tutor already exists).
- **Priority:** Recommended.

#### C4. Personal notes and bookmarks

- **What:** private notes and highlights on resources and experiments, and a bookmark (save for later) on any item, with a "My notes" list per course.
- **Why:** students currently keep notes elsewhere; keeping them next to the content helps revision.
- **How:** store notes per user and item; show them in a side panel; search them through ⌘K.
- **Complexity:** Medium.
- **Priority:** Optional.

### D. Staying on track

#### D1. Attendance "what it takes" projection

- **What:** next to the attendance percentage, a plain sentence such as "Attend the next 3 classes to get back above 75%" or "You can miss 2 classes and still stay above 75%", per course.
- **Why:** attendance shortage blocks exam eligibility in most Indian colleges, and students constantly calculate this by hand. Research says nudges work when they are concrete and actionable, and this is both.
- **How:** a small calculation from present, total and upcoming scheduled classes; shown on Today, Attendance and the course page; a gentle warning card when the margin is 1 class or less.
- **Complexity:** Low.
- **Priority:** **Essential.**

#### D2. One "everything due" list

- **What:** a single list of all open work across courses (assignments, experiments, later quizzes), grouped Overdue / Today / This week / Later, with filters.
- **Why:** Canvas and Moodle both moved to a central coursework list; AI LAB has Assignments and Lab as separate pages, so students check two places.
- **How:** either extend the Assignments page into "Work" with a type filter or add a "Due" view to the calendar. The Today page already computes most of this.
- **Complexity:** Low–Medium.
- **Priority:** Recommended.

#### D3. Weekly summary

- **What:** an optional email (and in-app card) every Monday: due this week, what was released last week, attendance status per course.
- **Why:** it reaches students who don't open the app; the randomised trial above showed weekly emails changed engagement.
- **How:** a scheduled job using the existing mail service and the Today data; one tap to turn it off.
- **Complexity:** Low–Medium.
- **Priority:** Optional (pairs with E1).

#### D4. Leave and absence requests

- **What:** students request leave for future classes or explain a past absence, attaching a medical certificate; teachers approve or reject; approved leave shows on the attendance record.
- **Why:** this is a routine process in Indian colleges that is still done on paper.
- **How:** a "Request leave" button on Attendance; a simple request with dates, reason and file; the teacher approves it. Whether approved leave counts toward the percentage is an institution rule.
- **Complexity:** Medium–High (teacher side, rules).
- **Priority:** Optional (confirm with the college first).

#### D5. Streaks and badges (caution)

- **What:** small rewards for regular study (revision streaks, all experiments verified on time).
- **Why:** they can help motivation, but reviews show the effect is usually short-lived, and badges are already planned after Release 1.
- **How:** if built, keep them quiet and personal (no public leaderboards), tied to real learning actions, and easy to hide.
- **Complexity:** Medium.
- **Priority:** Optional (defer).

### E. Reaching students outside the app

#### E1. Notification preferences and email

- **What:** per notification type, choose in-app, email or both; a quiet-hours setting; important items (grade released, correction requested, attendance warning) on by default.
- **Why:** Moodle and Canvas both let students choose channels; today all notifications are in-app only, so students miss them unless they log in.
- **How:** a "Notifications" tab in Settings; the email system already works (it sends reset codes); notifications reference the item and never include sensitive data.
- **Complexity:** Medium.
- **Priority:** **Essential.**

#### E2. Calendar subscription

- **What:** a private calendar link students add to Google Calendar, Outlook or their phone, so classes and due dates appear there automatically.
- **Why:** standard in Canvas; students live in their phone calendar. Guides advise subscribing (not importing) and warn that Google can take up to a day to refresh, which we should say in the UI.
- **How:** a secret, revocable iCal URL per student ("Reset link" in Settings); read-only; contains titles and times only.
- **Complexity:** Low–Medium.
- **Priority:** **Essential.**

#### E3. Install on phone (PWA) with offline reading and push

- **What:** "Install AI LAB" on Android and iPhone home screens; notes, experiment pages and question papers already opened stay readable offline; push notifications for important items.
- **Why:** many students use low-end phones on slow mobile data. A PWA gives most of a mobile app's value now, before the native app planned after Release 1.
- **How:** a web app manifest and a service worker that caches the app shell and read-only content; push with self-hosted VAPID keys; never cache sensitive data.
- **Complexity:** Medium–High.
- **Priority:** Recommended (only if the native app is far off).

### F. Communication

#### F1. Ask a question on an item

- **What:** a small "Ask the teacher" thread on each assignment, experiment and resource, private between the student and the course staff.
- **Why:** full discussions are after Release 1, but students need a way to ask about a specific task now; today they leave the app (WhatsApp) and the answer is lost.
- **How:** a thread per item per student; the teacher sees questions in their review queue; notification on reply.
- **Complexity:** Medium–High (teacher side).
- **Priority:** Optional (strongly useful; decide with the team against the "after Release 1" plan).

#### F2. Course announcements

- **What:** a pinned, dated announcement feed on each course's Overview, separate from personal notifications.
- **Why:** class changes, lab rescheduling and exam notices are currently not a defined content type.
- **How:** teachers post; students see the newest on the course banner and Today, and get a notification.
- **Complexity:** Medium.
- **Priority:** Recommended.

#### F3. Office hours and lab-slot booking

- **What:** teachers publish slots; students book one (doubt clearing, viva slots, extra lab time).
- **Why:** Canvas Scheduler covers this; viva slots in particular are a real scheduling problem.
- **How:** slots on the calendar with a capacity; booking adds it to the student's calendar feed.
- **Complexity:** Medium–High.
- **Priority:** Optional.

### G. Accessibility and comfort

#### G1. Dark mode

- **What:** finish the dark theme that Settings already lists as "soon".
- **Why:** students study at night; Moodle 5.3 and Canvas both have it. The design tokens already make this a theme task, not a redesign.
- **Complexity:** Medium (every token and the grain need a dark value).
- **Priority:** **Essential.**

#### G2. Reading comfort

- **What:** text size (3 steps), a dyslexia-friendly font option, and read-aloud for pages and experiments, with the current sentence highlighted.
- **Why:** these are standard in Canvas (Immersive Reader, dyslexia font) and help many students, not only those with a declared disability.
- **How:** text size and font as preferences (like Reduce motion); read-aloud with the browser's built-in speech synthesis, which needs no new service.
- **Complexity:** Low–Medium.
- **Priority:** **Essential** (text size and read-aloud), Optional (font).

#### G3. Accessibility pass

- **What:** a full keyboard and screen-reader check, contrast check on tinted cards, captions on videos, and alt text required on teacher images.
- **Why:** already in Phase 5 hardening; listed here because new student features should meet it from the start.
- **Complexity:** Medium.
- **Priority:** Essential (as a rule for every new feature).

### H. Refinements to existing screens

| # | Refinement | Why | Complexity | Priority |
| --- | --- | --- | --- | --- |
| H1 | **"Since you were last here"** on Today: new marks, comments and announcements since the previous sign-in (the user record already stores the previous login) | Students see what changed at a glance | Low | Recommended |
| H2 | **Completion and dates at the top of each activity** (as Moodle 5.2 did): "Due Fri 5 pm · 10 marks · Mark as done" | Less scrolling; clearer status | Low | Recommended |
| H3 | **Course progress explained:** what counts toward the % on the course card | Students question numbers they can't explain | Low | Recommended |
| H4 | **Keyboard shortcut sheet** (press ?) listing ⌘K, ⌘J and navigation keys | Makes existing shortcuts discoverable | Low | Optional |
| H5 | **Offline and reconnecting banner**, and drafts kept locally if the network drops mid-save | Protects work on unstable connections | Low–Medium | Recommended |
| H6 | **Search across content:** experiments, resources, papers and my notes in ⌘K (Phase 5 "full search", student part first) | Faster than browsing | Medium | Recommended |
| H7 | **Download my data** (submissions, marks, code) as a zip from Settings | Good privacy practice; students keep their work after the course | Medium | Optional |
| H8 | **Tutor transparency:** a short note on what the tutor can see, a per-course "AI help allowed" indicator set by the teacher, and tutor history | Builds trust; supports academic-integrity rules | Low–Medium | Recommended |

---

## 5. Priority summary

### Tier 1: before finalising the Student Section

| # | Feature | Complexity |
| --- | --- | --- |
| A1 | File and photo submissions | Medium |
| A2 | Recent feedback panel | Low |
| A3 | Submission receipts | Low |
| D1 | Attendance "what it takes" projection | Low |
| E1 | Notification preferences and email | Medium |
| E2 | Calendar subscription | Low–Medium |
| G1 | Dark mode | Medium |
| G2 | Text size and read-aloud | Low–Medium |

### Tier 2: with Phase 4 (lab and AI)

| # | Feature | Complexity |
| --- | --- | --- |
| B1 | Line-by-line review comments and version diff | Medium–High |
| B2 | Test results with a hint ladder | Medium |
| B5 | Viva readiness | Low–Medium |
| C3 | "Explain this" on any content | Low–Medium |
| H8 | Tutor transparency | Low–Medium |
| B3 | Printable lab record | Medium |

### Tier 3: with Phase 5 or after Release 1

A4 deadline rules · A5 rubric view · B4 code history · C1 question-paper insights · C2 spaced revision · C4 personal notes · D2 one "everything due" list · D3 weekly summary · D4 leave requests · F1 ask a question · F2 announcements · F3 booking · E3 PWA · H1–H7 refinements · D5 streaks and badges (last).

### Recommended not to build

- **Public leaderboards and rankings:** they discourage weaker students and invite gaming.
- **A separate AI chat page:** the orb and sidebar already put help everywhere; research shows separate tutor pages get little use.
- **AI that writes code or answers for the student:** conflicts with lab verification and academic integrity; keep AI hint-first.
- **Social feed or chat between students:** moderation burden; discussions are already planned for after Release 1 with proper controls.

---

## 6. Questions for the team

1. **Submissions:** which file types and maximum size should assignments accept? Are photos of handwritten work acceptable?
2. **Lab record:** does the college accept a printed, system-generated lab record, or only a handwritten notebook?
3. **Attendance:** do approved leaves count toward the percentage? Should the projection count only scheduled classes in the calendar?
4. **Email:** which notifications should go by email by default? Is a weekly summary wanted?
5. **Communication:** should a private "Ask the teacher" thread come before Release 1, or wait for discussions?
6. **AI:** may students use the tutor's hints during graded experiments, and should the teacher see how many hints were used?
7. **Phone:** is a PWA worth doing if the native app is planned soon after Release 1?

---

## Sources

- Canvas: [Rutgers, student dashboard changes](https://canvas.rutgers.edu/2026/05/25/canvas-student-dashboard-changes/) · [Instructure changelog](https://community.instructure.com/en/discussion/comment/1256853) · [Calendar feed (Canvas guide)](https://community.canvaslms.com/t5/Student-Guide/How-do-I-subscribe-to-the-Calendar-feed-using-Google-Calendar-as/ta-p/535) · [UMN calendar feed](https://it.umn.edu/services-technologies/how-tos/canvas-view-calendar-ical-feed-subscribe) · [Immersive Reader (CSULB)](https://www.csulb.edu/academic-technology-services/canvas-at-the-beach/canvas-immersive-reader) · [Accessibility features (IIT)](https://www.iit.edu/cli/digital-accessibility/a11y-canvas-features-students) · [Scheduler (UW–Madison)](https://kb.wisc.edu/101518)
- Moodle: [New for students 5.0](https://docs.moodle.org/500/en/New_for_students) · [5.3 new for students](https://docs.moodle.org/503/en/New_for_students) · [Activities overview](https://docs.moodle.org/500/en/Activities_overview) · [Catalyst: Moodle 5.0](https://www.catalyst-ca.net/blog/introducing-moodle-lms-5-0) · [Open LMS: 5.0 and 5.1 highlights](https://support.openlms.net/hc/en-us/articles/25767173553180-Moodle-5-0-And-5-1-Essential-Release-Highlights)
- Google Classroom: [Google: connected AI tools for students](https://blog.google/products-and-platforms/products/education/iste-students-2026) · [Workspace Updates, August 2026](https://workspaceupdates.googleblog.com/2026/08/gemini-in-google-classroom-is-expanding-to-users-of-all-ages-with-contextualized-Gemini-starter-prompts-for-students.html)
- D2L: [Lumi features](https://www.d2l.com/newsroom/new-d2l-lumi-features-enhance-personalized-learning-and-language-capabilities/)
- Programming: [GitHub Classroom feedback pull requests](https://docs.github.com/en/education/manage-coursework-with-github-classroom/teach-with-github-classroom/leave-feedback-with-pull-requests) · [GitHub autograding](https://docs.github.com/en/education/manage-coursework-with-github-classroom/teach-with-github-classroom/use-autograding) · [zyLabs guide](https://www.zybooks.com/zylabs-user-guide/) · [Codio features](https://codio.com/s/features)
- AI in learning: [KQED MindShift on Khanmigo](https://www.kqed.org/mindshift/66662/students-didnt-get-answers-from-khanmigo-they-didnt-want-its-questions-either) · [Edutopia: AI tutors with guardrails](https://www.edutopia.org/article/ai-tutors-work-guardrails/) · [Khan Academy: how we built AI tutoring tools](https://blog.khanacademy.org/how-we-built-ai-tutoring-tools) · [GPT-4 compiler error study (arXiv 2409.18661)](https://export.arxiv.org/pdf/2409.18661)
- Nudges and dashboards: [Randomised dashboard trial (Springer)](https://link.springer.com/article/10.1007/s10734-020-00560-z) · [Nudges review (IRRODL)](https://www.irrodl.org/index.php/irrodl/article/view/5407/5647)
- Spaced practice: [CMU Eberly Center](https://www.cmu.edu/teaching/resources/instructionalstrategies/activelearningstrategies/spacedopractice/) · [Times Higher Education on flashcards](https://timeshighereducation.com/campus/flash-cards-work-only-when-we-teach-students-how-use-them)
- Low bandwidth: [IJRASET: low-internet web apps for rural India](https://www.ijraset.com/research-paper/low-internet-optimized-web-applications-for-rural-india)
