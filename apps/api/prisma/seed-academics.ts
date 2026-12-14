/**
 * Demo academic content: courses, modules, resources, experiments, assignments, timetable,
 * attendance and notifications for the CHE semester 6 batch. Dates are relative to the
 * moment the seed runs, so the demo always looks current. Runs only on an empty course table.
 */
import type { PrismaClient } from '../src/generated/prisma/client.js';

const DAY = 864e5;
const now = new Date();
/** A date `d` days from now at the given local hour. */
function at(d: number, hour = 17, minute = 0) {
  const x = new Date(now.getTime() + d * DAY);
  x.setHours(hour, minute, 0, 0);
  return x;
}

type Ids = {
  institutionId: string;
  departmentId: string;
  semesterId: string;
  semesterStart: Date;
  teachers: Record<'anitha' | 'rahul' | 'lakshmi', string>;
  students: string[];
};

interface ExperimentSeed {
  number: number;
  title: string;
  aim: string;
  theory: string;
  algorithm: string;
  expectedOutput: string;
  starterCode: string;
  due: number;
  maxMarks: number;
  tests: { input: string; output: string; hidden?: boolean }[];
  viva: { q: string; a: string }[];
  quiz: { q: string; options: string[]; answer: number; why: string }[];
}
interface AssignmentSeed {
  title: string;
  instructions: string;
  opens: number;
  due: number;
  lateDays?: number;
  maxMarks: number;
}
interface ResourceSeed {
  title: string;
  kind: 'PAGE' | 'URL' | 'VIDEO';
  body?: string;
  url?: string;
  minutes?: number;
}
type ActivitySeed =
  | ({ type: 'RESOURCE' } & ResourceSeed)
  | ({ type: 'EXPERIMENT' } & ExperimentSeed)
  | ({ type: 'ASSIGNMENT' } & AssignmentSeed);
interface ModuleSeed {
  title: string;
  summary: string;
  availableFrom?: number;
  requiresPrevious?: boolean;
  activities: ActivitySeed[];
}
interface CourseSeed {
  code: string;
  title: string;
  description: string;
  tint: string;
  credits: number;
  teacher: keyof Ids['teachers'];
  /** [weekday 1–5, hour, kind, room] */
  timetable: [number, number, 'LECTURE' | 'LAB' | 'TUTORIAL', string][];
  modules: ModuleSeed[];
}

// ───────────────────────── Content ─────────────────────────

const PY_SETUP = `# Setting up Python

You will write every lab program in the **AI LAB workspace**, so there is nothing to install for lab work. To practise at home:

1. Download Python 3.12 or newer from python.org.
2. Install **VS Code** and its Python extension.
3. Open a terminal and check the version:

\`\`\`
python3 --version
\`\`\`

## Your first program

\`\`\`python
name = input("Your name: ")
print(f"Hello, {name}!")
\`\`\`

Run it, type your name, and press Enter. That is the whole loop you will use in every experiment: **write, run, check the output**.`;

const LOOPS = `# Loops cheat sheet

## \`for\` over a range

\`\`\`python
for i in range(1, 6):
    print(i)        # 1 2 3 4 5
\`\`\`

## \`while\` until a condition fails

\`\`\`python
n = 10
while n > 0:
    n -= 3
\`\`\`

## Useful patterns

- **Accumulate:** start with \`total = 0\`, add inside the loop.
- **Find the largest:** start with the first item, replace when you see a bigger one.
- **Stop early:** \`break\` leaves the loop; \`continue\` skips to the next turn.

> Off-by-one errors are the most common loop bug. \`range(n)\` stops **before** \`n\`.`;

const LINKED = `# Linked lists, explained

A **linked list** stores items in *nodes*. Each node holds a value and a reference to the next node.

\`\`\`python
class Node:
    def __init__(self, value):
        self.value = value
        self.next = None
\`\`\`

## Compared with arrays

- Inserting at the front is **O(1)**; an array has to shift every item.
- Reading the *k*-th item is **O(k)**; an array does it in **O(1)**.
- Linked lists never need resizing.

## Try it

Draw three nodes on paper and insert a fourth between the first and the second. Which references change?`;

const OSI = `# OSI and TCP/IP

The **OSI model** has seven layers. The **TCP/IP model**, which the Internet actually uses, merges them into four.

| OSI | TCP/IP | Example |
|---|---|---|
| Application, Presentation, Session | Application | HTTP, DNS |
| Transport | Transport | TCP, UDP |
| Network | Internet | IP |
| Data link, Physical | Link | Ethernet, Wi-Fi |

## Remember

- Each layer talks only to the layer directly above and below it.
- Data gets a new **header** at every layer on the way down (*encapsulation*).`;

const SUBNET = `# Subnetting step by step

Take **192.168.10.0/24** and split it into 4 equal subnets.

1. 4 subnets need **2 bits** (2² = 4). The new prefix is **/26**.
2. Each subnet has 2⁶ = **64 addresses**, 62 usable.
3. The subnets start at .0, .64, .128 and .192.

| Subnet | Range | Broadcast |
|---|---|---|
| 192.168.10.0/26 | .1 – .62 | .63 |
| 192.168.10.64/26 | .65 – .126 | .127 |

> Check: the block size is 256 − 192 = **64**.`;

const MCU = `# Microcontroller basics

A **microcontroller** is a small computer on one chip: CPU, memory and input/output pins.

## ATmega328P at a glance

- 8-bit AVR core at 16 MHz
- 32 KB flash, 2 KB SRAM, 1 KB EEPROM
- 23 general-purpose I/O pins, 6 of them PWM
- 6-channel 10-bit ADC

## Blink, the "hello world" of hardware

\`\`\`c
void setup() { pinMode(13, OUTPUT); }
void loop() {
  digitalWrite(13, HIGH); delay(500);
  digitalWrite(13, LOW);  delay(500);
}
\`\`\``;

const PLAN = `# Planning a project

A good proposal answers five questions:

1. **Problem:** what is wrong today, and for whom?
2. **Goal:** what will be true when you are done?
3. **Scope:** what is in, and just as important, what is out?
4. **Plan:** milestones with dates and owners.
5. **Risks:** what could stop you, and what will you do about it?

Keep it to **two pages**. Reviewers read many proposals.`;

const COURSES: CourseSeed[] = [
  {
    code: 'CHE601',
    title: 'Python Programming Lab',
    description:
      'Write, run and test Python programs, from your first loop to searching and sorting.',
    tint: 'sage',
    credits: 3,
    teacher: 'anitha',
    timetable: [
      [1, 10, 'LECTURE', 'Room 204'],
      [3, 13, 'LAB', 'Computer Lab 2'],
      [5, 13, 'LAB', 'Computer Lab 2'],
    ],
    modules: [
      {
        title: 'Getting started with Python',
        summary: 'Install nothing, run everything: input, output and arithmetic.',
        activities: [
          {
            type: 'RESOURCE',
            title: 'Setting up Python',
            kind: 'PAGE',
            body: PY_SETUP,
            minutes: 5,
          },
          {
            type: 'RESOURCE',
            title: 'The official Python tutorial',
            kind: 'URL',
            url: 'https://docs.python.org/3/tutorial/',
            minutes: 30,
          },
          {
            type: 'EXPERIMENT',
            number: 1,
            title: 'Sum and average of N numbers',
            aim: 'Read N numbers from the user and print their sum and average.',
            theory:
              'A loop can accumulate values into a running total. The average is the total divided by the count. Converting input with int() or float() turns text into numbers.',
            algorithm:
              '1. Read N.\n2. Set total = 0.\n3. Repeat N times: read a number and add it to total.\n4. average = total / N.\n5. Print total and average.',
            expectedOutput: 'Sum: 60\nAverage: 20.0',
            starterCode: 'n = int(input())\ntotal = 0\n# read n numbers and add them to total\n',
            due: -3,
            maxMarks: 10,
            tests: [
              { input: '3\n10\n20\n30', output: 'Sum: 60\nAverage: 20.0' },
              { input: '1\n7', output: 'Sum: 7\nAverage: 7.0' },
              { input: '4\n-1\n1\n-1\n1', output: 'Sum: 0\nAverage: 0.0', hidden: true },
            ],
            viva: [
              {
                q: 'Why do we convert input() with int()?',
                a: 'input() always returns text (a string). int() turns it into a number so we can add it.',
              },
              {
                q: 'What happens if N is 0?',
                a: 'Dividing by zero raises ZeroDivisionError, so the program should check N > 0 first.',
              },
              {
                q: 'Why is the average printed as 20.0, not 20?',
                a: 'The / operator always returns a float in Python 3.',
              },
            ],
            quiz: [
              {
                q: 'What does input() return?',
                options: ['int', 'float', 'str', 'bool'],
                answer: 2,
                why: 'input() always returns a string.',
              },
              {
                q: 'What is 7 / 2 in Python 3?',
                options: ['3', '3.5', '4', 'Error'],
                answer: 1,
                why: '/ is true division and gives 3.5; use // for 3.',
              },
              {
                q: 'Which loop fits "repeat N times"?',
                options: ['while True', 'for i in range(n)', 'if n', 'def n()'],
                answer: 1,
                why: 'range(n) produces exactly n values.',
              },
            ],
          },
          {
            type: 'EXPERIMENT',
            number: 2,
            title: 'Largest of three numbers',
            aim: 'Read three numbers and print the largest using if–elif–else.',
            theory:
              'Comparison operators return True or False. An if–elif–else chain runs exactly one branch: the first whose condition is true.',
            algorithm:
              '1. Read a, b and c.\n2. If a ≥ b and a ≥ c, the largest is a.\n3. Else if b ≥ c, the largest is b.\n4. Otherwise the largest is c.\n5. Print it.',
            expectedOutput: 'Largest: 42',
            starterCode: 'a = int(input())\nb = int(input())\nc = int(input())\n',
            due: 2,
            maxMarks: 10,
            tests: [
              { input: '7\n42\n13', output: 'Largest: 42' },
              { input: '5\n5\n5', output: 'Largest: 5' },
              { input: '-3\n-9\n-1', output: 'Largest: -1', hidden: true },
            ],
            viva: [
              {
                q: 'Why use ≥ instead of > ?',
                a: 'With equal values, > could skip every branch condition you expect; ≥ makes ties pick a valid answer.',
              },
              { q: 'Name a built-in that does this in one call.', a: 'max(a, b, c).' },
            ],
            quiz: [
              {
                q: 'How many branches of an if–elif–else run?',
                options: ['All true ones', 'Exactly one', 'At least two', 'None'],
                answer: 1,
                why: 'The first true condition wins; the rest are skipped.',
              },
              {
                q: 'What is 3 >= 3?',
                options: ['True', 'False', 'Error', 'None'],
                answer: 0,
                why: '≥ includes equality.',
              },
            ],
          },
        ],
      },
      {
        title: 'Control flow and functions',
        summary: 'Loops, conditions, and wrapping logic in reusable functions.',
        activities: [
          { type: 'RESOURCE', title: 'Loops cheat sheet', kind: 'PAGE', body: LOOPS, minutes: 4 },
          {
            type: 'EXPERIMENT',
            number: 3,
            title: 'Fibonacci series',
            aim: 'Print the first N terms of the Fibonacci series.',
            theory:
              'Each Fibonacci term is the sum of the two before it: 0, 1, 1, 2, 3, 5 … Two variables are enough to generate the series in a loop.',
            algorithm:
              '1. Read N.\n2. Set a = 0, b = 1.\n3. Repeat N times: print a, then set a, b = b, a + b.',
            expectedOutput: '0 1 1 2 3 5 8',
            starterCode: 'n = int(input())\na, b = 0, 1\n',
            due: 6,
            maxMarks: 10,
            tests: [
              { input: '7', output: '0 1 1 2 3 5 8' },
              { input: '1', output: '0' },
              { input: '10', output: '0 1 1 2 3 5 8 13 21 34', hidden: true },
            ],
            viva: [
              {
                q: 'What does a, b = b, a + b do?',
                a: 'It evaluates the right side first, then assigns both at once, so no temporary variable is needed.',
              },
              {
                q: 'What is the time complexity of the loop version?',
                a: 'O(N): one step per term.',
              },
            ],
            quiz: [
              {
                q: 'The 6th Fibonacci term (starting 0, 1) is…',
                options: ['3', '5', '8', '13'],
                answer: 1,
                why: '0, 1, 1, 2, 3, 5.',
              },
              {
                q: 'Recursive Fibonacci without memoisation is…',
                options: ['O(1)', 'O(N)', 'O(N²)', 'Exponential'],
                answer: 3,
                why: 'It recomputes the same terms many times.',
              },
            ],
          },
          {
            type: 'ASSIGNMENT',
            title: 'Functions worksheet',
            instructions:
              'Answer in your own words:\n\n1. What is the difference between a parameter and an argument?\n2. Write a function is_even(n) that returns True for even numbers.\n3. Explain what a function returns when it has no return statement.',
            opens: -4,
            due: 4,
            lateDays: 2,
            maxMarks: 10,
          },
        ],
      },
      {
        title: 'Searching and sorting',
        summary: 'Linear and binary search, and your first sorting algorithm.',
        requiresPrevious: true,
        activities: [
          {
            type: 'EXPERIMENT',
            number: 4,
            title: 'Binary search',
            aim: 'Find the position of a key in a sorted list using binary search.',
            theory:
              'Binary search halves the search range every step by comparing the key with the middle item, so it needs at most log₂N comparisons.',
            algorithm:
              '1. low = 0, high = N − 1.\n2. While low ≤ high: mid = (low + high) // 2.\n3. If items[mid] = key, return mid.\n4. If items[mid] < key, low = mid + 1; else high = mid − 1.\n5. Return −1.',
            expectedOutput: 'Found at index 3',
            starterCode: 'items = list(map(int, input().split()))\nkey = int(input())\n',
            due: 13,
            maxMarks: 10,
            tests: [
              { input: '2 5 8 12 16 23\n12', output: 'Found at index 3' },
              { input: '1 3 5\n4', output: 'Not found' },
              { input: '10\n10', output: 'Found at index 0', hidden: true },
            ],
            viva: [
              {
                q: 'Why must the list be sorted?',
                a: 'Halving relies on knowing which side of mid the key must be on.',
              },
            ],
            quiz: [
              {
                q: 'Binary search on 1,024 items needs at most…',
                options: ['10 steps', '32 steps', '512 steps', '1,024 steps'],
                answer: 0,
                why: 'log₂ 1024 = 10.',
              },
            ],
          },
          {
            type: 'EXPERIMENT',
            number: 5,
            title: 'Bubble sort',
            aim: 'Sort a list of numbers in ascending order using bubble sort.',
            theory:
              'Bubble sort repeatedly swaps adjacent items that are out of order. After each pass the largest remaining item settles at the end.',
            algorithm:
              '1. Repeat N − 1 passes.\n2. In each pass compare items[j] and items[j + 1]; swap if out of order.\n3. Stop early if a pass makes no swaps.',
            expectedOutput: '1 2 3 5 8',
            starterCode: 'items = list(map(int, input().split()))\n',
            due: 16,
            maxMarks: 10,
            tests: [
              { input: '5 1 8 3 2', output: '1 2 3 5 8' },
              { input: '1', output: '1', hidden: true },
            ],
            viva: [
              {
                q: 'What is the best case of optimised bubble sort?',
                a: 'O(N), when the list is already sorted and the first pass makes no swaps.',
              },
            ],
            quiz: [],
          },
        ],
      },
      {
        title: 'Files and exceptions',
        summary: 'Reading and writing files safely.',
        availableFrom: 20,
        activities: [],
      },
    ],
  },
  {
    code: 'CHE602',
    title: 'Data Structures',
    description: 'How data is organised in memory: arrays, linked lists, stacks, queues and trees.',
    tint: 'lavender',
    credits: 4,
    teacher: 'rahul',
    timetable: [
      [2, 9, 'LECTURE', 'Room 105'],
      [4, 9, 'LECTURE', 'Room 105'],
      [4, 14, 'LAB', 'Computer Lab 1'],
    ],
    modules: [
      {
        title: 'Arrays and linked lists',
        summary: 'Two ways to keep a sequence, and when to choose each.',
        activities: [
          {
            type: 'RESOURCE',
            title: 'Linked lists, explained',
            kind: 'PAGE',
            body: LINKED,
            minutes: 6,
          },
          {
            type: 'RESOURCE',
            title: 'VisuAlgo: linked list animations',
            kind: 'URL',
            url: 'https://visualgo.net/en/list',
            minutes: 15,
          },
          {
            type: 'ASSIGNMENT',
            title: 'Array operations: written answers',
            instructions:
              'Explain, with a small example for each, the time taken by these operations on an array of N items:\n\n1. Reading the item at index k\n2. Inserting at the front\n3. Searching for a value in an unsorted array',
            opens: -8,
            due: -2,
            maxMarks: 20,
          },
          {
            type: 'EXPERIMENT',
            number: 1,
            title: 'Stack using a list',
            aim: 'Implement push, pop and peek for a stack using a Python list.',
            theory:
              'A stack is last-in, first-out (LIFO). A Python list gives O(1) push and pop at its end with append() and pop().',
            algorithm:
              '1. Read operations line by line.\n2. "push x" → append x.\n3. "pop" → remove and print the last item, or "Empty".\n4. "peek" → print the last item without removing it.',
            expectedOutput: '30\n20',
            starterCode: 'stack = []\n',
            due: -1,
            maxMarks: 10,
            tests: [
              { input: 'push 10\npush 20\npush 30\npop\npeek', output: '30\n20' },
              { input: 'pop', output: 'Empty', hidden: true },
            ],
            viva: [
              {
                q: 'Give one real use of a stack.',
                a: 'Undo in an editor, the browser back button, or matching brackets.',
              },
              { q: 'What is stack underflow?', a: 'Popping from an empty stack.' },
            ],
            quiz: [
              {
                q: 'A stack is…',
                options: ['FIFO', 'LIFO', 'Sorted', 'Random access only'],
                answer: 1,
                why: 'Last in, first out.',
              },
            ],
          },
        ],
      },
      {
        title: 'Stacks and queues',
        summary: 'Expression evaluation and fair waiting lines.',
        activities: [
          {
            type: 'EXPERIMENT',
            number: 2,
            title: 'Queue using two stacks',
            aim: 'Build a FIFO queue using only two stacks.',
            theory:
              'Push onto an "in" stack. To dequeue, if the "out" stack is empty, move everything from "in" to "out", then pop from "out". Each item moves at most twice.',
            algorithm:
              '1. enqueue(x): in.append(x).\n2. dequeue(): if out is empty, move all of in to out.\n3. Pop from out.',
            expectedOutput: '1\n2',
            starterCode: 'inbox, outbox = [], []\n',
            due: 5,
            maxMarks: 10,
            tests: [{ input: 'enq 1\nenq 2\ndeq\ndeq', output: '1\n2' }],
            viva: [
              {
                q: 'What is the amortised cost of dequeue?',
                a: 'O(1): each item is moved from in to out only once.',
              },
            ],
            quiz: [],
          },
          {
            type: 'ASSIGNMENT',
            title: 'Infix to postfix by hand',
            instructions:
              'Convert these expressions to postfix and show the stack after every step:\n\n1. A + B * C\n2. (A + B) * C\n3. A * (B + C) / D',
            opens: -1,
            due: 8,
            lateDays: 1,
            maxMarks: 15,
          },
        ],
      },
      {
        title: 'Trees',
        summary: 'Binary trees and binary search trees.',
        requiresPrevious: true,
        activities: [],
      },
    ],
  },
  {
    code: 'CHE603',
    title: 'Computer Networks',
    description:
      'How computers talk: layers, addressing, routing and the protocols of the Internet.',
    tint: 'blue',
    credits: 3,
    teacher: 'anitha',
    timetable: [
      [2, 11, 'LECTURE', 'Room 204'],
      [5, 10, 'LECTURE', 'Room 204'],
    ],
    modules: [
      {
        title: 'Network models',
        summary: 'OSI and TCP/IP, and why layers help.',
        activities: [
          { type: 'RESOURCE', title: 'OSI and TCP/IP', kind: 'PAGE', body: OSI, minutes: 5 },
          {
            type: 'ASSIGNMENT',
            title: 'OSI layers: short notes',
            instructions:
              'Write a short note (3–4 lines) on each of the seven OSI layers, with one protocol or device for each.',
            opens: -6,
            due: 1,
            lateDays: 2,
            maxMarks: 10,
          },
        ],
      },
      {
        title: 'IP addressing',
        summary: 'IPv4 addresses, subnet masks and CIDR.',
        activities: [
          {
            type: 'RESOURCE',
            title: 'Subnetting step by step',
            kind: 'PAGE',
            body: SUBNET,
            minutes: 8,
          },
          {
            type: 'RESOURCE',
            title: 'Cisco: IP addressing and subnetting',
            kind: 'URL',
            url: 'https://www.cisco.com/c/en/us/support/docs/ip/routing-information-protocol-rip/13788-3.html',
            minutes: 20,
          },
          {
            type: 'ASSIGNMENT',
            title: 'Subnetting problems',
            instructions:
              'Split 172.16.0.0/16 into 8 equal subnets. For each subnet give the network address, the usable range and the broadcast address.',
            opens: 0,
            due: 10,
            maxMarks: 20,
          },
        ],
      },
    ],
  },
  {
    code: 'CHE604',
    title: 'Embedded Systems',
    description: 'Microcontrollers, sensors and the code that runs on small devices.',
    tint: 'sand',
    credits: 3,
    teacher: 'rahul',
    timetable: [
      [1, 14, 'LECTURE', 'Room 110'],
      [3, 10, 'LAB', 'Hardware Lab'],
    ],
    modules: [
      {
        title: 'Microcontroller basics',
        summary: 'What is inside a microcontroller, and how to blink an LED.',
        activities: [
          {
            type: 'RESOURCE',
            title: 'Microcontroller basics',
            kind: 'PAGE',
            body: MCU,
            minutes: 6,
          },
          {
            type: 'RESOURCE',
            title: 'Arduino documentation',
            kind: 'URL',
            url: 'https://docs.arduino.cc/',
            minutes: 15,
          },
          {
            type: 'ASSIGNMENT',
            title: 'ATmega328P pin diagram',
            instructions:
              'Describe the function of each port (B, C and D) of the ATmega328P and name two pins that have special functions.',
            opens: -9,
            due: -5,
            lateDays: 3,
            maxMarks: 10,
          },
        ],
      },
    ],
  },
  {
    code: 'CHE605',
    title: 'Project Management',
    description: 'Plan, run and present your final-year project.',
    tint: 'clay',
    credits: 2,
    teacher: 'lakshmi',
    timetable: [[4, 11, 'TUTORIAL', 'Seminar Hall']],
    modules: [
      {
        title: 'Planning a project',
        summary: 'From an idea to a two-page proposal.',
        activities: [
          { type: 'RESOURCE', title: 'Planning a project', kind: 'PAGE', body: PLAN, minutes: 4 },
          {
            type: 'ASSIGNMENT',
            title: 'Project proposal',
            instructions:
              'Submit a two-page proposal for your final-year project: problem, goal, scope, plan with milestones, and risks.',
            opens: -2,
            due: 12,
            maxMarks: 25,
          },
        ],
      },
    ],
  },
];

// ───────────────────────── Seeding ─────────────────────────

export async function seedAcademics(prisma: PrismaClient, ids: Ids) {
  if ((await prisma.course.count()) > 0) {
    console.log('Academic content already present; skipped.');
    return;
  }
  const [demo, ...others] = ids.students;
  const allStudents = ids.students;
  const byCode: Record<string, { courseId: string; activities: Record<string, string> }> = {};

  for (const c of COURSES) {
    const course = await prisma.course.create({
      data: {
        institutionId: ids.institutionId,
        departmentId: ids.departmentId,
        semesterId: ids.semesterId,
        code: c.code,
        title: c.title,
        description: c.description,
        tint: c.tint,
        credits: c.credits,
        status: 'PUBLISHED',
        staff: { create: { userId: ids.teachers[c.teacher], role: 'TEACHER' } },
        enrolments: {
          create: allStudents.map((userId) => ({ userId, enrolledAt: ids.semesterStart })),
        },
      },
    });
    byCode[c.code] = { courseId: course.id, activities: {} };

    for (const [mi, m] of c.modules.entries()) {
      const section = await prisma.courseSection.create({
        data: {
          courseId: course.id,
          title: m.title,
          summary: m.summary,
          position: mi + 1,
          status: 'PUBLISHED',
          availableFrom: m.availableFrom ? at(m.availableFrom, 8) : null,
          requiresPrevious: m.requiresPrevious ?? false,
        },
      });
      for (const [ai, a] of m.activities.entries()) {
        const activity = await prisma.activity.create({
          data: {
            courseId: course.id,
            sectionId: section.id,
            type: a.type,
            title: a.title,
            position: ai + 1,
            status: 'PUBLISHED',
            createdAt: at(a.type === 'ASSIGNMENT' ? a.opens : -7, 9),
          },
        });
        byCode[c.code]!.activities[a.title] = activity.id;
        if (a.type === 'RESOURCE') {
          await prisma.resource.create({
            data: {
              activityId: activity.id,
              kind: a.kind,
              body: a.body,
              url: a.url,
              minutes: a.minutes,
            },
          });
        } else if (a.type === 'ASSIGNMENT') {
          await prisma.assignment.create({
            data: {
              activityId: activity.id,
              instructions: a.instructions,
              opensAt: at(a.opens, 9),
              dueAt: at(a.due, 23, 59),
              cutoffAt: at(a.due + (a.lateDays ?? 0), 23, 59),
              maxMarks: a.maxMarks,
              latePolicy: a.lateDays ? { penaltyPerDayPct: 10, maxPenaltyPct: 30 } : {},
            },
          });
        } else {
          await prisma.experiment.create({
            data: {
              activityId: activity.id,
              number: a.number,
              aim: a.aim,
              theory: a.theory,
              algorithm: a.algorithm,
              expectedOutput: a.expectedOutput,
              starterCode: a.starterCode,
              dueAt: at(a.due, 23, 59),
              maxMarks: a.maxMarks,
              vivaQuestions: a.viva,
              practiceQuiz: a.quiz,
              testCases: {
                create: a.tests.map((t, i) => ({
                  position: i + 1,
                  input: t.input,
                  expectedOutput: t.output,
                  hidden: t.hidden ?? false,
                })),
              },
            },
          });
        }
      }
    }

    // Timetable: every weekday slot from the semester start to two weeks ahead.
    const start = new Date(ids.semesterStart);
    const end = at(14, 23);
    const sessions: {
      startsAt: Date;
      endsAt: Date;
      kind: 'LECTURE' | 'LAB' | 'TUTORIAL';
      room: string;
    }[] = [];
    for (let d = new Date(start); d <= end; d = new Date(d.getTime() + DAY)) {
      for (const [weekday, hour, kind, room] of c.timetable) {
        if (d.getDay() !== weekday) continue;
        const s = new Date(d);
        s.setHours(hour, 0, 0, 0);
        sessions.push({
          startsAt: s,
          endsAt: new Date(s.getTime() + (kind === 'LAB' ? 2 : 1) * 36e5),
          kind,
          room,
        });
      }
    }
    for (const [si, s] of sessions.entries()) {
      const taken = s.endsAt < now;
      const session = await prisma.classSession.create({
        data: {
          courseId: course.id,
          kind: s.kind,
          room: s.room,
          title: s.kind === 'LAB' ? 'Lab session' : s.kind === 'TUTORIAL' ? 'Tutorial' : 'Lecture',
          startsAt: s.startsAt,
          endsAt: s.endsAt,
          takenAt: taken ? s.endsAt : null,
          takenById: taken ? ids.teachers[c.teacher] : null,
        },
      });
      if (!taken) continue;
      await prisma.attendanceMark.createMany({
        data: allStudents.map((studentId, i) => {
          // Deterministic pattern: the demo student misses Embedded Systems sessions; a few others miss some.
          const absent =
            (studentId === demo && c.code === 'CHE604' && si % 2 === 0) ||
            (studentId === demo && c.code === 'CHE602' && si === 1) ||
            (i % 5 === 3 && si % 3 === 1);
          const late = !absent && i % 4 === 2 && si % 4 === 0;
          return {
            sessionId: session.id,
            studentId,
            status: absent ? 'ABSENT' : late ? 'LATE' : 'PRESENT',
            markedAt: s.endsAt,
          };
        }),
      });
    }
  }

  // ── The demo student's work (s.2401), plus some classmates for teacher views later ──
  const act = (code: string, title: string) => byCode[code]!.activities[title]!;
  const teacher = ids.teachers;

  async function code(
    code: string,
    title: string,
    studentId: string,
    status: 'PASSED' | 'IN_PROGRESS' | 'SUBMITTED',
    body: string,
    daysAgo: number,
  ) {
    await prisma.codeWork.create({
      data: {
        experimentId: act(code, title),
        studentId,
        code: body,
        status,
        submittedCode: status === 'PASSED' || status === 'SUBMITTED' ? body : null,
        submittedAt: status === 'PASSED' || status === 'SUBMITTED' ? at(-daysAgo, 15) : null,
      },
    });
  }
  /** Code sent for code review, and the teacher's decision on it. */
  async function review(
    code: string,
    title: string,
    studentId: string,
    state: 'SUBMITTED' | 'VERIFIED' | 'CORRECTION_REQUESTED',
    reviewer: string,
    opts: { marks?: number; comment?: string; daysAgo: number },
  ) {
    const exp = await prisma.experiment.findUniqueOrThrow({
      where: { activityId: act(code, title) },
    });
    const cw = await prisma.codeWork.findUnique({
      where: { experimentId_studentId: { experimentId: exp.activityId, studentId } },
    });
    const lab = await prisma.labSubmission.create({
      data: {
        experimentId: exp.activityId,
        studentId,
        status: state,
        currentVersionNo: 1,
        marks: state === 'VERIFIED' ? opts.marks : null,
        verifiedAt: state === 'VERIFIED' ? at(-opts.daysAgo + 1, 11) : null,
      },
    });
    const v = await prisma.labSubmissionVersion.create({
      data: {
        labSubmissionId: lab.id,
        versionNo: 1,
        code: cw?.submittedCode ?? '',
        submittedAt: at(-opts.daysAgo, 19),
      },
    });
    if (state === 'SUBMITTED') return;
    await prisma.labReview.create({
      data: {
        labSubmissionId: lab.id,
        versionId: v.id,
        reviewerId: reviewer,
        decision: state === 'VERIFIED' ? 'VERIFY' : 'CORRECTION',
        marks: state === 'VERIFIED' ? opts.marks : null,
        comment: opts.comment ?? '',
        createdAt: at(-opts.daysAgo + 1, state === 'VERIFIED' ? 11 : 12),
      },
    });
  }

  const SUM =
    'n = int(input())\ntotal = 0\nfor _ in range(n):\n    total += int(input())\nprint(f"Sum: {total}")\nprint(f"Average: {total / n}")\n';
  const MAX3 =
    'a = int(input())\nb = int(input())\nc = int(input())\nif a >= b and a >= c:\n    big = a\nelif b >= c:\n    big = b\nelse:\n    big = c\nprint(f"Largest: {big}")\n';
  const FIB =
    'n = int(input())\na, b = 0, 1\nterms = []\nfor _ in range(n):\n    terms.append(str(a))\n    # TODO: move to the next term\n';
  const STACK =
    'stack = []\nimport sys\nfor line in sys.stdin:\n    op = line.split()\n    if op[0] == "push":\n        stack.append(int(op[1]))\n    elif op[0] == "pop":\n        print(stack.pop() if stack else "Empty")\n    elif op[0] == "peek":\n        print(stack[-1])\n';

  await code('CHE601', 'Sum and average of N numbers', demo!, 'PASSED', SUM, 6);
  await review('CHE601', 'Sum and average of N numbers', demo!, 'VERIFIED', teacher.anitha, {
    marks: 9,
    comment: 'Clean, readable code. Add a check for N = 0 next time.',
    daysAgo: 5,
  });
  await code('CHE601', 'Largest of three numbers', demo!, 'PASSED', MAX3, 2);
  await review('CHE601', 'Largest of three numbers', demo!, 'SUBMITTED', teacher.anitha, {
    daysAgo: 1,
  });
  await code('CHE601', 'Fibonacci series', demo!, 'IN_PROGRESS', FIB, 0);
  await code('CHE602', 'Stack using a list', demo!, 'PASSED', STACK, 3);
  await review('CHE602', 'Stack using a list', demo!, 'CORRECTION_REQUESTED', teacher.rahul, {
    comment:
      'peek on an empty stack crashes with an IndexError. Handle it the way pop does, and print "Empty".',
    daysAgo: 2,
  });
  await prisma.activityCompletion.createMany({
    data: [
      { activityId: act('CHE601', 'Setting up Python'), userId: demo!, completedAt: at(-7, 20) },
      {
        activityId: act('CHE601', 'The official Python tutorial'),
        userId: demo!,
        completedAt: at(-6, 21),
      },
      {
        activityId: act('CHE602', 'Linked lists, explained'),
        userId: demo!,
        completedAt: at(-4, 19),
      },
      { activityId: act('CHE603', 'OSI and TCP/IP'), userId: demo!, completedAt: at(-3, 20) },
    ],
  });
  for (const [i, s] of others.slice(0, 8).entries()) {
    await code('CHE601', 'Sum and average of N numbers', s, 'PASSED', SUM, 6 - (i % 3));
    await review(
      'CHE601',
      'Sum and average of N numbers',
      s,
      i % 3 === 0 ? 'SUBMITTED' : 'VERIFIED',
      teacher.anitha,
      { marks: 7 + (i % 4), daysAgo: 4 },
    );
  }

  // Assignments
  async function submit(
    code: string,
    title: string,
    studentId: string,
    body: string,
    opts: {
      daysAgo: number;
      late?: boolean;
      grade?: { score: number; feedback: string; released: boolean; reviewer: string };
    },
  ) {
    const v = {
      versionNo: 1,
      textBody: body,
      late: opts.late ?? false,
      submittedAt: at(-opts.daysAgo, 21),
    };
    const sub = await prisma.submission.create({
      data: {
        assignmentId: act(code, title),
        studentId,
        status: opts.grade ? (opts.grade.released ? 'RELEASED' : 'GRADED') : 'SUBMITTED',
        currentVersionNo: 1,
        lastSubmittedAt: v.submittedAt,
        versions: { create: v },
      },
      include: { versions: true },
    });
    if (opts.grade) {
      await prisma.submissionReview.create({
        data: {
          submissionId: sub.id,
          versionId: sub.versions[0]!.id,
          reviewerId: opts.grade.reviewer,
          action: 'GRADE',
          score: opts.grade.score,
          feedback: opts.grade.feedback,
          createdAt: at(-opts.daysAgo + 1, 10),
          releasedAt: opts.grade.released ? at(-opts.daysAgo + 1, 16) : null,
        },
      });
    }
  }
  await submit(
    'CHE602',
    'Array operations: written answers',
    demo!,
    '1. Reading index k is O(1) because the address is computed directly…\n2. Inserting at the front is O(N): every item shifts one place…\n3. Searching an unsorted array is O(N) in the worst case…',
    {
      daysAgo: 3,
      grade: {
        score: 18,
        feedback: 'Clear examples. For Q3, also mention the best case.',
        released: true,
        reviewer: teacher.rahul,
      },
    },
  );
  await submit(
    'CHE604',
    'ATmega328P pin diagram',
    demo!,
    'Port B (PB0–PB7): digital I/O, SPI and the crystal pins…\nPort C (PC0–PC6): analog inputs (ADC0–ADC5) and RESET…\nPort D (PD0–PD7): digital I/O, UART RX/TX on PD0/PD1…',
    {
      daysAgo: 4,
      late: true,
      grade: {
        score: 8,
        feedback: 'Good detail on Port C.',
        released: false,
        reviewer: teacher.rahul,
      },
    },
  );
  await prisma.submission.create({
    data: {
      assignmentId: act('CHE603', 'OSI layers: short notes'),
      studentId: demo!,
      status: 'DRAFT',
      draftBody:
        'Physical layer: sends raw bits over a medium, e.g. cables and hubs.\nData link layer: ',
      draftSavedAt: at(0, 9, 30),
    },
  });

  // Announcements
  const ann = [
    [
      'CHE601',
      teacher.anitha,
      'Lab on Friday moves to Computer Lab 2',
      'From this week, Friday lab sessions are in Computer Lab 2 on the first floor. Be ready to explain your code in the viva.',
      -1,
    ],
    [
      'CHE602',
      teacher.rahul,
      'Unit test on stacks and queues',
      'A 30-minute unit test on stacks and queues will be held in the Thursday lecture next week. Revise both experiments.',
      -2,
    ],
    [
      'CHE605',
      teacher.lakshmi,
      'Form your project teams',
      'Teams of three or four. Send your team list with a working title before the proposal deadline.',
      -4,
    ],
  ] as const;
  for (const [c, author, title, body, d] of ann) {
    await prisma.announcement.create({
      data: {
        courseId: byCode[c]!.courseId,
        authorId: author,
        title,
        body,
        publishedAt: at(d, 10),
      },
    });
  }

  // Notifications for the demo student
  const n = (
    type: string,
    title: string,
    body: string,
    link: string,
    d: number,
    hour: number,
    read = false,
  ) => ({
    userId: demo!,
    type,
    title,
    body,
    link,
    createdAt: at(d, hour),
    readAt: read ? at(d, hour + 1) : null,
  });
  const exp = (c: string, t: string) => `/courses/${byCode[c]!.courseId}/experiments/${act(c, t)}`;
  const asg = (c: string, t: string) => `/assignments/${act(c, t)}`;
  await prisma.notification.createMany({
    data: [
      n(
        'deadline',
        'OSI layers: short notes is due tomorrow',
        'Computer Networks · your draft is saved',
        asg('CHE603', 'OSI layers: short notes'),
        0,
        8,
      ),
      n(
        'correction',
        'Correction requested: Stack using a list',
        'Rahul Krishnan asked you to add the empty-stack output.',
        exp('CHE602', 'Stack using a list'),
        -1,
        12,
      ),
      n(
        'marks',
        'Marks released: Array operations',
        'You scored 18 out of 20.',
        asg('CHE602', 'Array operations: written answers'),
        -2,
        16,
      ),
      n(
        'announcement',
        'Lab on Friday moves to Computer Lab 2',
        'Python Programming Lab',
        `/courses/${byCode.CHE601!.courseId}`,
        -1,
        10,
      ),
      n(
        'attendance',
        'Attendance below 75% in Embedded Systems',
        'Attend the next sessions to get back on track.',
        '/attendance',
        -2,
        9,
      ),
      n(
        'verified',
        'Code verified: Sum and average of N numbers',
        'Anitha Ramesh awarded 9 out of 10.',
        exp('CHE601', 'Sum and average of N numbers'),
        -4,
        11,
        true,
      ),
      n(
        'assignment',
        'New assignment: Subnetting problems',
        'Computer Networks · due in 10 days',
        asg('CHE603', 'Subnetting problems'),
        0,
        9,
        true,
      ),
      n(
        'resource',
        'New resource: Subnetting step by step',
        'Computer Networks',
        `/courses/${byCode.CHE603!.courseId}`,
        -1,
        15,
        true,
      ),
    ],
  });

  console.log(`Academic content: ${COURSES.length} courses for ${allStudents.length} students.`);
}
