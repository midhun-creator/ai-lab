# Attendance export to Excel (built 14 Dec 2026)

Teachers and assistants download saved attendance as an `.xlsx` workbook from the register: **Export to Excel** on a course's Register tab (date range) and on a roll sheet (this session or a date range).

## Rules

- Same access as the register: staff on the course (`staffRole`). Others get 404; non-teachers 403.
- Only **saved** registers (`class_sessions.taken_at` set) are exported. Sessions in the range that were never taken are left out, counted and named in the dialog and in the workbook.
- One session that was never saved, or a range with nothing saved, gets **409** with the reason. The dialog asks the server first (`…/export/summary`) and disables Download in that case.
- On a roll sheet with unsaved changes, the dialog warns that the export holds the saved register.
- Dates are days in the institution's time zone (`institutions.timezone`), both ends included, at most a year.
- Each export is audited (`attendance.exported`).

## Workbook

- **Register** sheet: title, department, semester, teachers, period and counts on top; then one row per student (registration number, name), one column per session (`Tue 01 Dec 2026 / 09:00 · Lecture`), coloured statuses, and Present, Late, Absent, Excused, Attendance %. Late counts as attended; excused is left out, as everywhere else. A student not enrolled at a session shows "Not on roll". Header row and the first two columns stay in view.
- **Sessions** sheet: date, day, start, end, type, title, room, who took it, when it was saved, and counts.
- Filename: `attendance-<CODE>-<from>-to-<to>.xlsx` or `attendance-<CODE>-<date>-<type>.xlsx`.

## Endpoints

`GET /teacher/classes/:id/attendance/export/summary` and `GET /teacher/classes/:id/attendance/export`, with `?sessionId=` or `?from=YYYY-MM-DD&to=YYYY-MM-DD`.

The workbook is written by `apps/api/src/common/xlsx.ts`: SpreadsheetML zipped with Node's `zlib`, no new dependency. Text cells are inline strings, so a value starting with `=` stays text.
