/** Date and time wording used across the student area. Server time is the truth; this only formats. */

const DAY = 864e5;

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

/** Whole calendar days from today to the date (0 = today, 1 = tomorrow, −1 = yesterday). */
export function dayDiff(iso: string, now = new Date()) {
  return Math.round((startOfDay(new Date(iso)).getTime() - startOfDay(now).getTime()) / DAY);
}

export function formatTime(iso: string) {
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(
    new Date(iso),
  );
}

export function formatDate(
  iso: string,
  opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' },
) {
  return new Intl.DateTimeFormat(undefined, opts).format(new Date(iso));
}

export function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso));
}

export function formatTimeRange(startIso: string, endIso: string) {
  return `${formatTime(startIso)} – ${formatTime(endIso)}`;
}

/** "Due today, 11:59 pm" · "Due tomorrow" · "Due Fri, 18 Dec" · "Overdue by 2 days". */
export function formatDue(iso: string, now = new Date()) {
  const d = dayDiff(iso, now);
  const past = new Date(iso).getTime() < now.getTime();
  if (past) {
    const days = Math.max(1, -d);
    return d === 0
      ? `Was due at ${formatTime(iso)}`
      : `Overdue by ${days} day${days === 1 ? '' : 's'}`;
  }
  if (d === 0) return `Due today, ${formatTime(iso)}`;
  if (d === 1) return `Due tomorrow, ${formatTime(iso)}`;
  if (d < 7) return `Due ${formatDate(iso, { weekday: 'long' })}`;
  return `Due ${formatDate(iso, { weekday: 'short', day: 'numeric', month: 'short' })}`;
}

/** How urgent a deadline is: drives the colour of due chips. */
export function dueUrgency(iso: string, now = new Date()): 'overdue' | 'soon' | 'later' {
  const ms = new Date(iso).getTime() - now.getTime();
  if (ms < 0) return 'overdue';
  if (ms < 2 * DAY) return 'soon';
  return 'later';
}

export function greeting(now = new Date()) {
  const h = now.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}
