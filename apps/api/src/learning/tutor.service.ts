import { Injectable, Logger } from '@nestjs/common';
import type {
  TutorAskRequest,
  TutorExperiment,
  TutorExperimentRef,
  TutorReply,
  TutorStatus,
} from '@ailab/contracts';
import { SettingsService } from '../settings/settings.service.js';
import { StudentService } from './student.service.js';

const DAY = 864e5;

/**
 * The AI tutor's built-in engine. It answers what can be answered from the student's own
 * records (deadlines, attendance, marks, timetable, the experiment's brief, viva and quiz
 * practice). Open questions go to the AI server when one is connected; without it the tutor
 * says so plainly instead of inventing an answer (roadmap rule 6).
 */
@Injectable()
export class TutorService {
  private readonly log = new Logger(TutorService.name);

  constructor(
    private readonly student: StudentService,
    private readonly settings: SettingsService,
  ) {}

  async status(
    userId: string,
    institutionId: string,
    experimentId?: string,
  ): Promise<TutorStatus> {
    await this.settings.assertStudentFeature(institutionId, 'aiTutor');
    const exp = experimentId ? await this.findExperiment(userId, experimentId) : null;
    return {
      aiAvailable: !!(await this.settings.aiGatewayUrl(institutionId)),
      experiment: exp ? ref(exp) : null,
      suggestions: exp
        ? [
            'Explain the aim simply',
            'Give me a hint',
            'Practise the viva',
            'Quiz me on this experiment',
          ]
        : [
            "What's due this week?",
            "How's my attendance?",
            'How am I doing?',
            "What's my next class?",
            'Practise a viva',
            'Anything I need to fix?',
          ],
    };
  }

  async ask(userId: string, institutionId: string, req: TutorAskRequest): Promise<TutorReply> {
    await this.settings.assertStudentFeature(institutionId, 'aiTutor');
    const tz = validZone(req.timeZone);
    const m = req.message.toLowerCase();
    const exp = req.experimentId ? await this.findExperiment(userId, req.experimentId) : null;
    const has = (...words: string[]) => words.some((w) => m.includes(w));

    if (/^(hi|hello|hey|good (morning|afternoon|evening))\b/.test(m) && m.length < 40) {
      return this.greet(userId, institutionId, exp);
    }
    if (has('viva')) return this.viva(userId, m, exp);
    if (has('quiz', 'test me', 'mcq')) return this.quiz(userId, m, exp);
    if (has('hint', 'stuck', 'how do i', 'how to start')) return this.hint(userId, m, exp);
    if (has('explain', 'aim', 'theory', 'algorithm', 'what is this', 'about this experiment')) {
      const target = exp ?? (await this.matchExperiment(userId, m));
      if (target) return this.explain(userId, target);
    }
    if (has('attendance', 'absent', 'present', 'bunk', 'miss', 'shortage')) {
      return this.attendance(userId, institutionId);
    }
    if (has('fix', 'correction', 'feedback', 'review', 'teacher said', 'returned')) {
      return this.corrections(userId, tz);
    }
    if (has('due', 'deadline', 'pending', 'to do', 'todo', 'homework', 'submit', 'assignment')) {
      return this.due(userId, institutionId, tz);
    }
    if (has('class', 'timetable', 'schedule', 'lecture', 'tomorrow', 'today')) {
      return this.schedule(userId, tz, has('tomorrow'));
    }
    if (has('mark', 'grade', 'score', 'result', 'doing', 'perform', 'progress', 'average')) {
      return this.performance(userId);
    }
    return this.open(req.message, exp, await this.settings.aiGatewayUrl(institutionId));
  }

  /* ───────────── Intents ───────────── */

  private async greet(
    userId: string,
    institutionId: string,
    exp: TutorExperiment | null,
  ): Promise<TutorReply> {
    const s = await this.status(userId, institutionId, exp?.id);
    return {
      text: exp
        ? `Hi! I can see you're on **Experiment ${exp.number}: ${exp.title}**. I can explain it, give you a hint, or run a viva practice.`
        : 'Hi! Ask me about your deadlines, attendance, marks or timetable, or practise a viva before your lab.',
      cards: [],
      suggestions: s.suggestions.slice(0, 4),
      source: 'builtin',
    };
  }

  private async due(userId: string, institutionId: string, tz: string): Promise<TutorReply> {
    const t = await this.student.today(userId, institutionId);
    const week = t.due.filter((d) => Date.parse(d.dueAt) <= Date.now() + 7 * DAY);
    if (!week.length) {
      return {
        text: "Nothing is due in the next 7 days. You're all caught up.",
        cards: [],
        suggestions: ['How am I doing?', 'Practise a viva'],
        source: 'builtin',
      };
    }
    const first = week[0]!;
    const overdue = week.filter((d) => d.status === 'Overdue').length;
    return {
      text:
        `You have **${week.length} ${week.length === 1 ? 'thing' : 'things'} due** in the next 7 days. ` +
        (overdue
          ? `**${overdue} ${overdue === 1 ? 'is' : 'are'} already overdue**, so start with ${overdue === 1 ? 'that one' : 'those'}.`
          : Date.parse(first.dueAt) < Date.now()
            ? `Start with **${first.title}**: it was due ${when(first.dueAt, tz)}.`
            : `The closest is **${first.title}**, due ${when(first.dueAt, tz)}.`),
      cards: [
        {
          type: 'list',
          title: 'Due this week',
          items: week.map((d) => ({
            title: d.title,
            meta: `${d.course.code} · ${when(d.dueAt, tz)}`,
            link: d.link,
            badge: d.status,
          })),
        },
      ],
      suggestions: ['Anything I need to fix?', "What's my next class?"],
      source: 'builtin',
      link: { label: 'Open assignments', to: '/assignments' },
    };
  }

  private async attendance(userId: string, institutionId: string): Promise<TutorReply> {
    const a = await this.student.attendance(userId, institutionId);
    const pct = a.overall.pct;
    if (pct == null) {
      return {
        text: 'No classes have been marked yet, so there is no attendance to show.',
        cards: [],
        suggestions: ["What's my next class?"],
        source: 'builtin',
      };
    }
    const low = a.courses.filter((c) => c.pct != null && c.pct < a.threshold);
    const lowText = low.length
      ? ` But **${low.map((c) => c.course.title).join(', ')}** ${low.length === 1 ? 'is' : 'are'} below ${a.threshold}%. ` +
        low
          .map((c) => {
            const n = recover(c.present + c.late, c.total, a.threshold);
            return `Attend the next ${n} ${c.course.code} ${n === 1 ? 'class' : 'classes'} to get back above it.`;
          })
          .join(' ')
      : ' Every course is above the line. Keep it up.';
    return {
      text: `Your overall attendance is **${pct}%** (${a.overall.attended} of ${a.overall.total} classes). You need ${a.threshold}%.${lowText}`,
      cards: [
        {
          type: 'bars',
          title: 'Attendance by course',
          threshold: a.threshold,
          items: a.courses.map((c) => ({ label: c.course.code, value: c.pct ?? 0 })),
        },
      ],
      suggestions: ["What's my next class?", "What's due this week?"],
      source: 'builtin',
      link: { label: 'Open attendance', to: '/attendance' },
    };
  }

  private async performance(userId: string): Promise<TutorReply> {
    const p = await this.student.performance(userId);
    const o = p.overall;
    const recent = p.timeline.slice(0, 4);
    return {
      text:
        (o.assignmentsPct != null
          ? `Across the marks your teachers have released, you're averaging **${o.assignmentsPct}%** on assignments. `
          : 'No assignment marks have been released yet. ') +
        `**${o.labsVerified} of ${o.labsTotal}** experiments are verified, and you've submitted ${o.submitted} of ${o.assignmentsTotal} assignments.`,
      cards: [
        {
          type: 'stat',
          label: 'Assignments average',
          value: o.assignmentsPct == null ? '—' : `${o.assignmentsPct}%`,
          caption: `${o.labsVerified}/${o.labsTotal} experiments verified`,
          tone: o.assignmentsPct != null && o.assignmentsPct >= 60 ? 'good' : undefined,
        },
        ...(recent.length
          ? [
              {
                type: 'list' as const,
                title: 'Latest grades',
                items: recent.map((f) => ({
                  title: f.title,
                  meta: `${f.course.code} · ${f.score ?? '—'}/${f.maxMarks}`,
                  link: f.link,
                  badge: f.status,
                })),
              },
            ]
          : []),
      ],
      suggestions: ['Anything I need to fix?', "How's my attendance?"],
      source: 'builtin',
      link: { label: 'Open my performance', to: '/reports' },
    };
  }

  private async corrections(userId: string, tz: string): Promise<TutorReply> {
    const labs = await this.student.labs(userId);
    const fix = labs.filter((l) => l.status === 'CORRECTION_REQUESTED');
    const asg = (await this.student.assignments(userId)).filter((a) => a.state === 'RETURNED');
    const items = [
      ...fix.map((l) => ({
        title: `Experiment ${l.number}: ${l.title}`,
        meta: `${l.course.code} · code due ${when(l.dueAt, tz)}`,
        link: `/courses/${l.course.id}/experiments/${l.id}`,
        badge: 'Correction required',
      })),
      ...asg.map((a) => ({
        title: a.title,
        meta: `${a.course.code} · returned for changes`,
        link: `/assignments/${a.id}`,
        badge: 'Returned',
      })),
    ];
    if (!items.length) {
      return {
        text: 'Nothing needs fixing right now. No corrections or returned work.',
        cards: [],
        suggestions: ["What's due this week?", 'How am I doing?'],
        source: 'builtin',
      };
    }
    return {
      text: `**${items.length} ${items.length === 1 ? 'piece of work needs' : 'pieces of work need'}** your attention. Open ${items.length === 1 ? 'it' : 'each one'} to read your teacher's comment, fix it and submit a new version.`,
      cards: [{ type: 'list', title: 'Needs fixing', items }],
      suggestions: ["What's due this week?"],
      source: 'builtin',
    };
  }

  private async schedule(userId: string, tz: string, tomorrow: boolean): Promise<TutorReply> {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const from = new Date(start.getTime() + (tomorrow ? DAY : 0));
    const to = new Date(from.getTime() + DAY);
    const events = (await this.student.calendar(userId, from, to)).filter((e) =>
      ['lecture', 'lab', 'tutorial'].includes(e.type),
    );
    const upcoming = tomorrow
      ? events
      : events.filter((e) => Date.parse(e.endsAt ?? e.startsAt) > Date.now());
    const day = tomorrow ? 'tomorrow' : 'today';
    if (!upcoming.length) {
      return {
        text: tomorrow ? 'You have no classes tomorrow.' : 'No more classes today.',
        cards: [],
        suggestions: tomorrow
          ? ["What's due this week?"]
          : ["What's on tomorrow?", "What's due this week?"],
        source: 'builtin',
      };
    }
    const next = upcoming[0]!;
    return {
      text: `You have **${upcoming.length} ${upcoming.length === 1 ? 'class' : 'classes'}** ${tomorrow ? 'tomorrow' : 'left today'}. ${tomorrow ? 'The first' : 'Next'} is **${next.title}** at ${time(next.startsAt, tz)}.`,
      cards: [
        {
          type: 'list',
          title: `Classes ${day}`,
          items: upcoming.map((e) => ({
            title: e.title,
            meta: `${e.course.code} · ${time(e.startsAt, tz)}${e.endsAt ? `–${time(e.endsAt, tz)}` : ''}`,
          })),
        },
      ],
      suggestions: tomorrow
        ? ["What's due this week?"]
        : ["What's on tomorrow?", "What's due this week?"],
      source: 'builtin',
      link: { label: 'Open calendar', to: '/calendar' },
    };
  }

  private async explain(userId: string, e: TutorExperiment): Promise<TutorReply> {
    const d = await this.student.experiment(userId, e.id);
    return {
      text: `**Experiment ${d.number}: ${d.title}.** ${d.aim}\n\n${d.theory}`,
      cards: [{ type: 'steps', title: 'The steps', items: splitSteps(d.algorithm) }],
      suggestions: ['Give me a hint', 'Practise the viva', 'Quiz me on this experiment'],
      source: 'builtin',
      link: { label: 'Open the experiment', to: `/courses/${d.course.id}/experiments/${d.id}` },
    };
  }

  private async hint(userId: string, m: string, exp: TutorExperiment | null): Promise<TutorReply> {
    const target = exp ?? (await this.matchExperiment(userId, m));
    if (!target) return this.pickExperiment(userId, 'a hint');
    const d = await this.student.experiment(userId, target.id);
    const steps = splitSteps(d.algorithm);
    // A hint, not the answer: the first step that is likely unfinished, plus a question.
    const at = d.code.status === 'NOT_STARTED' ? 0 : Math.min(steps.length - 1, 1);
    return {
      text: `Here's a nudge for **${d.title}**, not the full answer. Focus on this step: **${steps[at] ?? d.aim}**\n\nAsk yourself: what should your program print for the first visible test, \`${d.tests[0]?.input.replace(/\n/g, ' ') || 'no input'}\`? Work it out by hand first, then make the code do the same.`,
      cards: [],
      suggestions: ['Explain the aim simply', 'Practise the viva'],
      source: 'builtin',
      link: { label: 'Open the workspace', to: `/workspace/${d.id}` },
    };
  }

  private async viva(userId: string, m: string, exp: TutorExperiment | null): Promise<TutorReply> {
    const target =
      exp ?? (await this.matchExperiment(userId, m)) ?? (await this.nextExperiment(userId));
    if (!target) return this.pickExperiment(userId, 'viva practice');
    if (!target.viva.length) {
      return {
        text: `Your teacher hasn't added viva questions for **${target.title}** yet.`,
        cards: [],
        suggestions: ['Quiz me on this experiment'],
        source: 'builtin',
      };
    }
    return {
      text: `Viva practice for **Experiment ${target.number}: ${target.title}**. Say each answer out loud first, then reveal it.`,
      cards: [{ type: 'viva', experiment: ref(target), questions: target.viva }],
      suggestions: ['Quiz me on this experiment', 'Explain the aim simply'],
      source: 'builtin',
    };
  }

  private async quiz(userId: string, m: string, exp: TutorExperiment | null): Promise<TutorReply> {
    const target =
      exp ?? (await this.matchExperiment(userId, m)) ?? (await this.nextExperiment(userId));
    if (!target) return this.pickExperiment(userId, 'a quiz');
    if (!target.quiz.length) {
      return {
        text: `There's no practice quiz for **${target.title}** yet.`,
        cards: [],
        suggestions: ['Practise the viva'],
        source: 'builtin',
      };
    }
    return {
      text: `A quick ${target.quiz.length}-question quiz on **${target.title}**. It's only for practice and isn't graded.`,
      cards: [{ type: 'quiz', experiment: ref(target), questions: target.quiz }],
      suggestions: ['Practise the viva', 'Give me a hint'],
      source: 'builtin',
    };
  }

  private async pickExperiment(userId: string, what: string): Promise<TutorReply> {
    const all = (await this.student.tutor(userId)).experiments;
    return {
      text: `Which experiment do you want ${what} for?`,
      cards: [],
      suggestions: all.slice(0, 4).map((e) => `${cap(what)}: experiment ${e.number}, ${e.title}`),
      source: 'builtin',
    };
  }

  /** Anything the built-in engine can't answer. */
  private async open(
    message: string,
    exp: TutorExperiment | null,
    url: string,
  ): Promise<TutorReply> {
    if (url) {
      try {
        const res = await fetch(new URL('/v1/tutor', url), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ message, experiment: exp ? { title: exp.title } : null }),
          signal: AbortSignal.timeout(20_000),
        });
        if (res.ok) {
          const body = (await res.json()) as { text?: string };
          if (body.text) return { text: body.text, cards: [], suggestions: [], source: 'ai' };
        }
      } catch (err) {
        this.log.warn(`AI gateway failed: ${String(err)}`);
      }
      return {
        text: "I couldn't reach the AI server just now. Try again in a moment.",
        cards: [],
        suggestions: [],
        source: 'none',
      };
    }
    return {
      text: "I can't answer open questions yet: your college hasn't connected the AI server. Right now I can help with your **deadlines, attendance, marks, timetable**, and **explain, hint, viva and quiz** for any open experiment.",
      cards: [],
      suggestions: exp
        ? ['Explain the aim simply', 'Give me a hint', 'Practise the viva']
        : ["What's due this week?", "How's my attendance?", 'Practise a viva'],
      source: 'none',
    };
  }

  /* ───────────── Helpers ───────────── */

  private async findExperiment(userId: string, id: string) {
    return (await this.student.tutor(userId)).experiments.find((e) => e.id === id) ?? null;
  }

  /** "experiment 3", "exp 2 of data structures", or words of the title. */
  private async matchExperiment(userId: string, m: string) {
    const all = (await this.student.tutor(userId)).experiments;
    const n = /\bexp(?:eriment)?\.?\s*(\d+)/.exec(m)?.[1];
    if (n) {
      const same = all.filter((e) => e.number === Number(n));
      return (
        same.find(
          (e) =>
            m.includes(e.course.code.toLowerCase()) || m.includes(e.course.title.toLowerCase()),
        ) ??
        same[0] ??
        null
      );
    }
    return (
      all.find((e) =>
        e.title
          .toLowerCase()
          .split(/\W+/)
          .filter((w) => w.length > 3)
          .some((w) => m.includes(w)),
      ) ?? null
    );
  }

  /** The experiment the student is most likely preparing for. */
  private async nextExperiment(userId: string) {
    const labs = await this.student.labs(userId);
    const open = labs.find((l) => !l.locked && l.status !== 'VERIFIED');
    return open ? this.findExperiment(userId, open.id) : null;
  }
}

function ref(e: TutorExperiment): TutorExperimentRef {
  return { id: e.id, number: e.number, title: e.title, course: e.course };
}

function splitSteps(algorithm: string) {
  return algorithm
    .split('\n')
    .map((l) => l.replace(/^\s*\d+[.)]\s*/, '').trim())
    .filter(Boolean);
}

function recover(attended: number, total: number, threshold: number) {
  if (!total || (attended / total) * 100 >= threshold) return 0;
  return Math.ceil((threshold * total - 100 * attended) / (100 - threshold));
}

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function validZone(tz?: string) {
  try {
    if (tz) {
      new Intl.DateTimeFormat('en', { timeZone: tz });
      return tz;
    }
  } catch {
    /* fall through */
  }
  return 'Asia/Kolkata';
}

function time(iso: string, tz: string) {
  return new Intl.DateTimeFormat('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: tz,
  }).format(new Date(iso));
}

/** "today, 11:59 pm", "tomorrow, 9:00 am", "Fri 12 Dec", "2 days ago". */
function when(iso: string, tz: string) {
  const d = new Date(iso);
  const key = (x: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(x);
  const today = key(new Date());
  const days = Math.round((Date.parse(key(d)) - Date.parse(today)) / DAY);
  if (days === 0) return `today, ${time(iso, tz)}`;
  if (days === 1) return `tomorrow, ${time(iso, tz)}`;
  if (days === -1) return 'yesterday';
  if (days < 0) return `${-days} days ago`;
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: tz,
  }).format(d);
}
