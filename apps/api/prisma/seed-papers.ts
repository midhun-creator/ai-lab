/**
 * Demo question papers: last year's exams and this semester's internal tests for each course.
 * Dates are relative to the moment the seed runs. Runs only while the paper table is empty, so
 * it can be added to a database that was seeded before papers existed.
 */
import type { ExamKind, PrismaClient } from '../src/generated/prisma/client.js';

const DAY = 864e5;
/** A date-only value `d` days from now. */
function day(d: number) {
  const x = new Date(Date.now() + d * DAY);
  return new Date(Date.UTC(x.getFullYear(), x.getMonth(), x.getDate()));
}

interface PaperSeed {
  title: string;
  kind: ExamKind;
  daysAgo: number;
  durationMinutes: number;
  maxMarks: number;
  body: string;
  fileUrl?: string;
  /** Left unpublished: proves drafts never reach students. */
  draft?: boolean;
}

const paper = (parts: {
  instructions: string;
  a: string[];
  b: string[];
  aMarks: number;
  bMarks: number;
}) =>
  `## Instructions

${parts.instructions}

## Part A · ${parts.a.length} × ${parts.aMarks} = ${parts.a.length * parts.aMarks} marks

Answer **all** questions.

${parts.a.map((q, i) => `${i + 1}. ${q}`).join('\n')}

## Part B · ${parts.b.length} × ${parts.bMarks} = ${parts.b.length * parts.bMarks} marks

Answer **all** questions. Each has an **either / or** choice.

${parts.b.map((q, i) => `${parts.a.length + i + 1}. ${q}`).join('\n\n')}
`;

const PAPERS: Record<string, PaperSeed[]> = {
  CHE601: [
    {
      title: 'Internal Test 1',
      kind: 'INTERNAL',
      daysAgo: 38,
      durationMinutes: 90,
      maxMarks: 50,
      body: paper({
        instructions: 'Write programs in Python 3. Comment each program briefly.',
        aMarks: 2,
        bMarks: 8,
        a: [
          'What is the difference between `int(input())` and `input()`?',
          'Write the output of `print(7 // 2, 7 % 2, 7 / 2)`.',
          'What does `range(2, 10, 3)` produce?',
          'Name two mutable and two immutable built-in types.',
          'What is an infinite loop? Give a one-line example.',
        ],
        b: [
          '(a) Write a program to read N numbers and print their sum and average.\n   **or**\n   (b) Write a program to check whether a number is a palindrome.',
          '(a) Explain `for` and `while` loops with one example each.\n   **or**\n   (b) Write a program to print the first N Fibonacci numbers.',
          '(a) Write a function `is_prime(n)` and use it to list the primes below 50.\n   **or**\n   (b) Explain positional, keyword and default arguments with examples.',
          '(a) Write a program to count vowels, consonants and digits in a string.\n   **or**\n   (b) Explain string slicing with five examples.',
          '(a) Write a program to find the largest and smallest element of a list without `max()` or `min()`.\n   **or**\n   (b) Explain list, tuple and dictionary with one use case each.',
        ],
      }),
    },
    {
      title: 'End Semester Examination',
      kind: 'END_SEMESTER',
      daysAgo: 385,
      durationMinutes: 180,
      maxMarks: 100,
      fileUrl: 'https://example.edu/papers/che601-end-sem.pdf',
      body: paper({
        instructions: 'Answer all questions. Assume Python 3. Draw flowcharts where asked.',
        aMarks: 2,
        bMarks: 16,
        a: [
          'Define a variable. What are Python’s naming rules?',
          'What is the use of `pass`?',
          'Differentiate a list from a tuple.',
          'What does `enumerate()` return?',
          'Write a list comprehension for the squares of 1 to 10.',
          'What is recursion? Give its two parts.',
          'What is the time complexity of linear search?',
          'What is a module? How do you import one?',
          'What does `with open(...) as f` guarantee?',
          'Name three exceptions Python can raise and when.',
        ],
        b: [
          '(a) Write a program for bubble sort and trace it on [5, 1, 4, 2].\n   **or**\n   (b) Write a program for binary search and explain why the list must be sorted.',
          '(a) Explain functions, scope and return values with a program.\n   **or**\n   (b) Write a recursive program for factorial and draw its call stack for n = 4.',
          '(a) Write a program to read a text file and print the ten most common words.\n   **or**\n   (b) Explain exception handling with `try`, `except`, `else` and `finally`.',
          '(a) Implement a stack using a list with push, pop and peek.\n   **or**\n   (b) Write a menu-driven program for a student marks register using a dictionary.',
          '(a) Explain classes and objects with a `BankAccount` example.\n   **or**\n   (b) Compare iteration and recursion with programs for the sum of digits.',
        ],
      }),
    },
    {
      title: 'Model Examination',
      kind: 'MODEL',
      daysAgo: 410,
      durationMinutes: 180,
      maxMarks: 100,
      body: paper({
        instructions: 'Answer all questions. Assume Python 3.',
        aMarks: 2,
        bMarks: 16,
        a: [
          'What is an interpreter?',
          'What does `len()` return for a dictionary?',
          'Write the output of `"abc" * 3`.',
          'What is the difference between `==` and `is`?',
          'What is a docstring?',
          'Define slicing.',
          'What does `sorted()` return?',
          'What is a lambda function?',
          'Write a one-line swap of `a` and `b`.',
          'What is a nested loop?',
        ],
        b: [
          '(a) Write a program to print a multiplication table for N.\n   **or**\n   (b) Write a program to reverse a number using a `while` loop.',
          '(a) Explain string methods `split`, `join`, `strip` and `replace` with examples.\n   **or**\n   (b) Write a program to check whether two strings are anagrams.',
          '(a) Write a program for selection sort.\n   **or**\n   (b) Write a program to remove duplicates from a list while keeping order.',
          '(a) Explain dictionaries with a word-frequency program.\n   **or**\n   (b) Explain sets and their operations with examples.',
          '(a) Write a program to read marks and print grades using `if`/`elif`.\n   **or**\n   (b) Explain file modes and write a program to copy one file to another.',
        ],
      }),
    },
    {
      title: 'Internal Test 2 (draft)',
      kind: 'INTERNAL',
      daysAgo: -10,
      durationMinutes: 90,
      maxMarks: 50,
      body: 'Not published yet.',
      draft: true,
    },
  ],
  CHE602: [
    {
      title: 'Internal Test 1',
      kind: 'INTERNAL',
      daysAgo: 36,
      durationMinutes: 90,
      maxMarks: 50,
      body: paper({
        instructions: 'Use diagrams wherever needed.',
        aMarks: 2,
        bMarks: 8,
        a: [
          'Define an abstract data type.',
          'What is the best case of bubble sort?',
          'Differentiate a stack from a queue.',
          'What is Big-O notation?',
          'Convert `A + B * C` to postfix.',
        ],
        b: [
          '(a) Implement a stack with an array and explain overflow.\n   **or**\n   (b) Evaluate the postfix expression `6 2 3 + - 3 8 2 / + *` step by step.',
          '(a) Explain a circular queue with insert and delete.\n   **or**\n   (b) Explain the applications of stacks.',
          '(a) Write the algorithm for linear search and analyse it.\n   **or**\n   (b) Write the algorithm for binary search and analyse it.',
          '(a) Trace insertion sort on [8, 3, 5, 1, 9].\n   **or**\n   (b) Compare bubble, selection and insertion sort.',
          '(a) Explain a singly linked list with insertion at the front.\n   **or**\n   (b) Explain how a queue is used in a printer spooler.',
        ],
      }),
    },
    {
      title: 'End Semester Examination',
      kind: 'END_SEMESTER',
      daysAgo: 380,
      durationMinutes: 180,
      maxMarks: 100,
      fileUrl: 'https://example.edu/papers/che602-end-sem.pdf',
      body: paper({
        instructions: 'Answer all questions. Draw neat diagrams.',
        aMarks: 2,
        bMarks: 16,
        a: [
          'What is a doubly linked list?',
          'Define a binary search tree.',
          'What is the height of a tree?',
          'List the traversals of a binary tree.',
          'What is hashing?',
          'Define a collision.',
          'What is a graph?',
          'Differentiate BFS and DFS.',
          'What is a priority queue?',
          'What is the worst case of quicksort?',
        ],
        b: [
          '(a) Explain insertion and deletion in a BST.\n   **or**\n   (b) Explain AVL rotations with examples.',
          '(a) Explain open addressing and chaining.\n   **or**\n   (b) Explain a min-heap and heapsort.',
          '(a) Explain BFS with an example graph.\n   **or**\n   (b) Explain Dijkstra’s algorithm.',
          '(a) Explain merge sort and analyse it.\n   **or**\n   (b) Explain quicksort and analyse it.',
          '(a) Explain a circular linked list.\n   **or**\n   (b) Explain sparse matrix representation.',
        ],
      }),
    },
  ],
  CHE603: [
    {
      title: 'Internal Test 1',
      kind: 'INTERNAL',
      daysAgo: 35,
      durationMinutes: 90,
      maxMarks: 50,
      body: paper({
        instructions: 'Answer briefly and to the point.',
        aMarks: 2,
        bMarks: 8,
        a: [
          'Expand OSI.',
          'What does the transport layer do?',
          'Differentiate a hub from a switch.',
          'What is a MAC address?',
          'Name two connection-oriented protocols.',
        ],
        b: [
          '(a) Explain the OSI model with a diagram.\n   **or**\n   (b) Compare the OSI and TCP/IP models.',
          '(a) Explain network topologies.\n   **or**\n   (b) Explain guided and unguided media.',
          '(a) Explain CSMA/CD.\n   **or**\n   (b) Explain framing methods.',
          '(a) Explain error detection with CRC.\n   **or**\n   (b) Explain Hamming code.',
          '(a) Explain stop-and-wait ARQ.\n   **or**\n   (b) Explain sliding window protocols.',
        ],
      }),
    },
    {
      title: 'End Semester Examination',
      kind: 'END_SEMESTER',
      daysAgo: 378,
      durationMinutes: 180,
      maxMarks: 100,
      body: paper({
        instructions: 'Answer all questions.',
        aMarks: 2,
        bMarks: 16,
        a: [
          'What is subnetting?',
          'What is the use of ARP?',
          'Differentiate TCP and UDP.',
          'What is DNS?',
          'What is a socket?',
          'What is congestion?',
          'Define throughput.',
          'What is NAT?',
          'What is HTTP?',
          'What is a firewall?',
        ],
        b: [
          '(a) Explain IPv4 addressing and subnet 192.168.1.0/24 into four subnets.\n   **or**\n   (b) Explain IPv6 and its advantages.',
          '(a) Explain distance vector routing.\n   **or**\n   (b) Explain link state routing.',
          '(a) Explain TCP connection setup and teardown.\n   **or**\n   (b) Explain TCP congestion control.',
          '(a) Explain DNS resolution step by step.\n   **or**\n   (b) Explain HTTP and HTTPS.',
          '(a) Explain email protocols SMTP, POP3 and IMAP.\n   **or**\n   (b) Explain network security threats and defences.',
        ],
      }),
    },
  ],
  CHE604: [
    {
      title: 'End Semester Examination',
      kind: 'END_SEMESTER',
      daysAgo: 376,
      durationMinutes: 180,
      maxMarks: 100,
      body: paper({
        instructions: 'Answer all questions. Draw block diagrams wherever needed.',
        aMarks: 2,
        bMarks: 16,
        a: [
          'What is an embedded system?',
          'Differentiate a microprocessor and a microcontroller.',
          'What is a GPIO pin?',
          'What is PWM?',
          'What is a watchdog timer?',
          'What is an interrupt?',
          'What is UART?',
          'Differentiate I2C and SPI.',
          'What is an RTOS?',
          'What is debouncing?',
        ],
        b: [
          '(a) Explain the architecture of an 8-bit microcontroller.\n   **or**\n   (b) Explain the memory organisation of a microcontroller.',
          '(a) Explain timers and counters.\n   **or**\n   (b) Explain interrupt handling.',
          '(a) Explain serial communication with UART.\n   **or**\n   (b) Explain the I2C protocol.',
          '(a) Write a program to blink an LED with a delay.\n   **or**\n   (b) Write a program to read a push button and drive an LED.',
          '(a) Explain task scheduling in an RTOS.\n   **or**\n   (b) Explain power management in embedded systems.',
        ],
      }),
    },
  ],
  CHE605: [
    {
      title: 'End Semester Examination',
      kind: 'END_SEMESTER',
      daysAgo: 374,
      durationMinutes: 180,
      maxMarks: 100,
      body: paper({
        instructions: 'Answer all questions.',
        aMarks: 2,
        bMarks: 16,
        a: [
          'Define a project.',
          'What is scope creep?',
          'What is a milestone?',
          'Expand WBS.',
          'What is a Gantt chart?',
          'What is the critical path?',
          'What is a stakeholder?',
          'What is risk?',
          'What is a sprint?',
          'What is a project charter?',
        ],
        b: [
          '(a) Explain the project life cycle.\n   **or**\n   (b) Explain the role of a project manager.',
          '(a) Prepare a WBS for a college website project.\n   **or**\n   (b) Explain estimation techniques.',
          '(a) Find the critical path for a given network (draw your own with six activities).\n   **or**\n   (b) Explain PERT with an example.',
          '(a) Explain risk identification and mitigation.\n   **or**\n   (b) Explain quality management.',
          '(a) Explain Agile and Scrum.\n   **or**\n   (b) Compare Waterfall and Agile.',
        ],
      }),
    },
  ],
};

export async function seedQuestionPapers(prisma: PrismaClient) {
  if ((await prisma.questionPaper.count()) > 0) {
    console.log('Question papers already present; skipped.');
    return;
  }
  let n = 0;
  for (const [code, papers] of Object.entries(PAPERS)) {
    const courses = await prisma.course.findMany({ where: { code }, select: { id: true } });
    for (const course of courses) {
      for (const p of papers) {
        await prisma.questionPaper.create({
          data: {
            courseId: course.id,
            title: p.title,
            kind: p.kind,
            heldOn: day(-p.daysAgo),
            durationMinutes: p.durationMinutes,
            maxMarks: p.maxMarks,
            body: p.body,
            fileUrl: p.fileUrl ?? null,
            status: p.draft ? 'DRAFT' : 'PUBLISHED',
          },
        });
        n++;
      }
    }
  }
  console.log(`Seeded ${n} question papers.`);
}
